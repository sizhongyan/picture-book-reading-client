"""Replace an unused Bluetooth permission with CAMERA in a compiled APK.

The base Capacitor APK has a binary AndroidManifest.xml and does not include
the CAMERA permission. Rebuilding all resources with Apktool changes unrelated
resources on the supplied APK, so this script performs the minimal safe edit:
it rewrites one existing UTF-8 permission string in place, keeping its shorter
length and the original compiled XML structure.
"""

from __future__ import annotations

import sys
import struct
import zipfile
from pathlib import Path

from patch_android_manifest import (
    NO_INDEX,
    RES_XML_START_ELEMENT_TYPE,
    StringPool,
    find_string_pool,
    read_u16,
    read_u32,
    write_u32,
)


OLD_PERMISSION = "android.permission.BLUETOOTH_CONNECT"
NEW_PERMISSION = "android.permission.CAMERA"
OLD_FEATURE = "android.hardware.bluetooth_le"
NEW_FEATURE = "android.hardware.camera"
NEW_VERSION_CODE = 3
NEW_VERSION_NAME = "3.0"


class PermissionPatchError(RuntimeError):
    """Raised when the compiled permission string cannot be patched safely."""


def read_utf8_length_size(manifest: bytes, cursor: int) -> int:
    """Return the byte width of a compiled UTF-8 string length field."""
    return 1 if manifest[cursor] & 0x80 == 0 else 2


def write_utf8_length(
    manifest: bytearray,
    cursor: int,
    value: int,
    field_size: int,
) -> None:
    """Write a short UTF-8 length while retaining the original field width."""
    if field_size == 1:
        if value >= 0x80:
            raise PermissionPatchError("Replacement UTF-8 length is too large")
        manifest[cursor] = value
        return
    manifest[cursor] = 0x80 | ((value >> 8) & 0x7F)
    manifest[cursor + 1] = value & 0xFF


def replace_utf16_string(
    manifest: bytearray,
    string_pool: StringPool,
    string_index: int,
    replacement: str,
) -> None:
    """Replace one compiled UTF-16 string without moving the string table."""
    offsets_start = string_pool.chunk_offset + string_pool.header_size
    string_offset = struct.unpack_from(
        "<I",
        manifest,
        offsets_start + string_index * 4,
    )[0]
    cursor = string_pool.chunk_offset + string_pool.strings_start + string_offset
    first_length = struct.unpack_from("<H", manifest, cursor)[0]
    if first_length & 0x8000:
        old_character_length = ((first_length & 0x7FFF) << 16) | struct.unpack_from(
            "<H",
            manifest,
            cursor + 2,
        )[0]
        length_size = 4
    else:
        old_character_length = first_length
        length_size = 2
    if len(replacement) > old_character_length:
        raise PermissionPatchError("Replacement string does not fit in place")

    if length_size == 4:
        packed_length = 0x80000000 | len(replacement)
        struct.pack_into("<I", manifest, cursor, packed_length)
    else:
        struct.pack_into("<H", manifest, cursor, len(replacement))
    data_cursor = cursor + length_size
    replacement_bytes = replacement.encode("utf-16le")
    old_byte_length = old_character_length * 2
    manifest[data_cursor : data_cursor + old_byte_length] = (
        replacement_bytes + b"\0" * (old_byte_length - len(replacement_bytes))
    )


def replace_pool_string(
    manifest: bytearray,
    string_pool: StringPool,
    string_index: int,
    replacement: str,
) -> None:
    """Replace a UTF-8 or UTF-16 string without moving the string table."""
    if not string_pool.is_utf8:
        replace_utf16_string(manifest, string_pool, string_index, replacement)
        return
    offsets_start = string_pool.chunk_offset + string_pool.header_size
    string_offset = read_u32(manifest, offsets_start + string_index * 4)
    cursor = string_pool.chunk_offset + string_pool.strings_start + string_offset

    character_length_size = read_utf8_length_size(manifest, cursor)
    byte_length_cursor = cursor + character_length_size
    byte_length_size = read_utf8_length_size(manifest, byte_length_cursor)
    old_byte_length = (
        manifest[byte_length_cursor]
        if byte_length_size == 1
        else ((manifest[byte_length_cursor] & 0x7F) << 8)
        | manifest[byte_length_cursor + 1]
    )
    data_cursor = byte_length_cursor + byte_length_size
    replacement_bytes = replacement.encode("utf-8")
    if len(replacement_bytes) > old_byte_length:
        raise PermissionPatchError("Replacement string does not fit in place")

    write_utf8_length(
        manifest,
        cursor,
        len(replacement),
        character_length_size,
    )
    write_utf8_length(
        manifest,
        byte_length_cursor,
        len(replacement_bytes),
        byte_length_size,
    )
    manifest[data_cursor : data_cursor + old_byte_length] = (
        replacement_bytes + b"\0" * (old_byte_length - len(replacement_bytes))
    )


def patch_apk(source_path: Path, destination_path: Path) -> None:
    """Copy an APK and patch its compiled manifest permission string."""
    with zipfile.ZipFile(source_path, "r") as source_archive:
        manifest = bytearray(source_archive.read("AndroidManifest.xml"))
        string_pool = find_string_pool(manifest)
        old_index = next(
            (
                index
                for index in range(string_pool.string_count)
                if string_pool.get(index) == OLD_PERMISSION
            ),
            None,
        )
        if old_index is None:
            raise PermissionPatchError("Bluetooth permission string was not found")
        replace_pool_string(manifest, string_pool, old_index, NEW_PERMISSION)
        old_feature_index = next(
            (
                index
                for index in range(string_pool.string_count)
                if string_pool.get(index) == OLD_FEATURE
            ),
            None,
        )
        if old_feature_index is not None:
            replace_pool_string(manifest, string_pool, old_feature_index, NEW_FEATURE)
        patch_manifest_version(manifest, string_pool)

        with zipfile.ZipFile(destination_path, "w") as destination_archive:
            for entry in source_archive.infolist():
                contents = (
                    bytes(manifest)
                    if entry.filename == "AndroidManifest.xml"
                    else source_archive.read(entry.filename)
                )
                destination_archive.writestr(entry, contents)


def patch_manifest_version(manifest: bytearray, string_pool: StringPool) -> None:
    """Update manifest versionCode and versionName for the new client build."""
    manifest_index = next(
        (
            index
            for index in range(string_pool.string_count)
            if string_pool.get(index) == "manifest"
        ),
        NO_INDEX,
    )
    version_code_index = next(
        (
            index
            for index in range(string_pool.string_count)
            if string_pool.get(index) == "versionCode"
        ),
        NO_INDEX,
    )
    version_name_index = next(
        (
            index
            for index in range(string_pool.string_count)
            if string_pool.get(index) == "versionName"
        ),
        NO_INDEX,
    )
    if NO_INDEX in (manifest_index, version_code_index, version_name_index):
        raise PermissionPatchError("Manifest version attributes were not found")

    patched_version_code = False
    patched_version_name = False
    offset = read_u16(manifest, 2)
    while offset + 8 <= len(manifest):
        chunk_type = read_u16(manifest, offset)
        header_size = read_u16(manifest, offset + 2)
        chunk_size = read_u32(manifest, offset + 4)
        if chunk_size < 8 or offset + chunk_size > len(manifest):
            break
        if chunk_type == RES_XML_START_ELEMENT_TYPE:
            extension_offset = offset + header_size
            element_name_index = read_u32(manifest, extension_offset + 4)
            if element_name_index == manifest_index:
                attribute_start = read_u16(manifest, extension_offset + 8)
                attribute_size = read_u16(manifest, extension_offset + 10)
                attribute_count = read_u16(manifest, extension_offset + 12)
                attributes_offset = extension_offset + attribute_start
                for index in range(attribute_count):
                    attribute_offset = attributes_offset + index * attribute_size
                    attribute_name_index = read_u32(
                        manifest,
                        attribute_offset + 4,
                    )
                    if attribute_name_index == version_code_index:
                        write_u32(
                            manifest,
                            attribute_offset + 16,
                            NEW_VERSION_CODE,
                        )
                        patched_version_code = True
                    if attribute_name_index == version_name_index:
                        version_string_index = read_u32(
                            manifest,
                            attribute_offset + 8,
                        )
                        replace_pool_string(
                            manifest,
                            string_pool,
                            version_string_index,
                            NEW_VERSION_NAME,
                        )
                        patched_version_name = True
        offset += chunk_size
    if not patched_version_code or not patched_version_name:
        raise PermissionPatchError("Manifest version attributes were not patched")


def main() -> None:
    """Run the permission patch tool from the command line."""
    if len(sys.argv) != 3:
        raise SystemExit(
            "Usage: patch_apk_camera_permission.py <source.apk> <output.apk>"
        )
    patch_apk(Path(sys.argv[1]), Path(sys.argv[2]))
    print(f"Patched CAMERA permission: {sys.argv[2]}")


if __name__ == "__main__":
    main()
