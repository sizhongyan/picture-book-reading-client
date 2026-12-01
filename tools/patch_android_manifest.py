"""Enable Android cleartext HTTP in a compiled binary AndroidManifest.xml.

The mobile client talks to a service hosted over plain HTTP. Android targetSdk
28+ rejects cleartext traffic unless the application manifest explicitly sets
android:usesCleartextTraffic="true".

This utility patches that boolean in the binary XML without decoding or
recompiling application resources. The file size remains unchanged.
"""

from __future__ import annotations

import struct
import sys
from pathlib import Path


RES_XML_TYPE = 0x0003
RES_STRING_POOL_TYPE = 0x0001
RES_XML_START_ELEMENT_TYPE = 0x0102
TYPE_INT_BOOLEAN = 0x12
NO_INDEX = 0xFFFFFFFF


class ManifestPatchError(RuntimeError):
    """Raised when the manifest cannot be patched safely."""


def read_u16(data: bytes, offset: int) -> int:
    return struct.unpack_from("<H", data, offset)[0]


def read_u32(data: bytes, offset: int) -> int:
    return struct.unpack_from("<I", data, offset)[0]


def write_u32(data: bytearray, offset: int, value: int) -> None:
    struct.pack_into("<I", data, offset, value)


class StringPool:
    """Readable subset of Android's ResStringPool chunk."""

    def __init__(self, manifest: bytes, chunk_offset: int) -> None:
        chunk_type = read_u16(manifest, chunk_offset)
        if chunk_type != RES_STRING_POOL_TYPE:
            raise ManifestPatchError("Manifest does not contain an XML string pool")

        self.data = manifest
        self.chunk_offset = chunk_offset
        self.header_size = read_u16(manifest, chunk_offset + 2)
        self.chunk_size = read_u32(manifest, chunk_offset + 4)
        self.string_count = read_u32(manifest, chunk_offset + 8)
        self.flags = read_u32(manifest, chunk_offset + 16)
        self.strings_start = read_u32(manifest, chunk_offset + 20)
        self.is_utf8 = bool(self.flags & 0x100)

    def get(self, index: int) -> str:
        if index in (NO_INDEX, 0xFFFFFFFF):
            return ""
        if index >= self.string_count:
            raise ManifestPatchError(f"String index out of range: {index}")

        offsets_start = self.chunk_offset + self.header_size
        string_offset = read_u32(self.data, offsets_start + index * 4)
        cursor = self.chunk_offset + self.strings_start + string_offset
        if self.is_utf8:
            cursor = self._skip_utf8_length(cursor)
            byte_length = self._read_utf8_length(cursor)
            cursor += self._utf8_length_size(cursor)
            return self.data[cursor : cursor + byte_length].decode(
                "utf-8", errors="replace"
            )

        utf16_length = read_u16(self.data, cursor)
        if utf16_length & 0x8000:
            utf16_length = ((utf16_length & 0x7FFF) << 16) | read_u16(
                self.data, cursor + 2
            )
            cursor += 4
        else:
            cursor += 2
        byte_length = utf16_length * 2
        return self.data[cursor : cursor + byte_length].decode(
            "utf-16le", errors="replace"
        )

    def _skip_utf8_length(self, cursor: int) -> int:
        return cursor + self._utf8_length_size(cursor)

    def _read_utf8_length(self, cursor: int) -> int:
        first = self.data[cursor]
        if first & 0x80 == 0:
            return first
        return ((first & 0x7F) << 8) | self.data[cursor + 1]

    def _utf8_length_size(self, cursor: int) -> int:
        return 1 if self.data[cursor] & 0x80 == 0 else 2


def find_string_pool(manifest: bytes) -> StringPool:
    if len(manifest) < 8 or read_u16(manifest, 0) != RES_XML_TYPE:
        raise ManifestPatchError("Input is not compiled Android binary XML")

    offset = read_u16(manifest, 2)
    while offset + 8 <= len(manifest):
        chunk_type = read_u16(manifest, offset)
        chunk_size = read_u32(manifest, offset + 4)
        if chunk_size < 8 or offset + chunk_size > len(manifest):
            raise ManifestPatchError("Invalid XML chunk size")
        if chunk_type == RES_STRING_POOL_TYPE:
            return StringPool(manifest, offset)
        offset += chunk_size

    raise ManifestPatchError("XML string pool not found")


def patch_manifest(manifest_path: Path) -> None:
    """Set usesCleartextTraffic=true in one compiled manifest in place."""

    manifest = bytearray(manifest_path.read_bytes())
    strings = find_string_pool(manifest)
    application_index = next(
        (index for index in range(strings.string_count) if strings.get(index) == "application"),
        NO_INDEX,
    )
    cleartext_index = next(
        (
            index
            for index in range(strings.string_count)
            if strings.get(index) == "usesCleartextTraffic"
        ),
        NO_INDEX,
    )
    if application_index == NO_INDEX or cleartext_index == NO_INDEX:
        raise ManifestPatchError("Required manifest attributes are missing")

    patched = False
    offset = read_u16(manifest, 2)
    while offset + 8 <= len(manifest):
        chunk_type = read_u16(manifest, offset)
        header_size = read_u16(manifest, offset + 2)
        chunk_size = read_u32(manifest, offset + 4)
        if chunk_size < 8 or offset + chunk_size > len(manifest):
            raise ManifestPatchError("Invalid XML chunk size")

        if chunk_type == RES_XML_START_ELEMENT_TYPE:
            extension_offset = offset + header_size
            element_name_index = read_u32(manifest, extension_offset + 4)
            if element_name_index == application_index:
                attribute_start = read_u16(manifest, extension_offset + 8)
                attribute_size = read_u16(manifest, extension_offset + 10)
                attribute_count = read_u16(manifest, extension_offset + 12)
                attributes_offset = extension_offset + attribute_start
                for index in range(attribute_count):
                    attribute_offset = attributes_offset + index * attribute_size
                    attribute_name_index = read_u32(manifest, attribute_offset + 4)
                    if attribute_name_index != cleartext_index:
                        continue
                    data_type = manifest[attribute_offset + 15]
                    if data_type != TYPE_INT_BOOLEAN:
                        raise ManifestPatchError(
                            "usesCleartextTraffic is not stored as a boolean"
                        )
                    write_u32(manifest, attribute_offset + 16, 1)
                    patched = True
                    break
        offset += chunk_size

    if not patched:
        raise ManifestPatchError("application.usesCleartextTraffic was not found")
    manifest_path.write_bytes(manifest)


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("Usage: patch_android_manifest.py <AndroidManifest.xml>")
    manifest_path = Path(sys.argv[1])
    patch_manifest(manifest_path)
    print(f"Enabled cleartext HTTP: {manifest_path}")


if __name__ == "__main__":
    main()
