"""Generate fixture PDFs for agent-dialpad full-screen PDF reader tests.

Generates:
1. tests/fixtures/pdf/single_page.pdf (1 page)
2. tests/fixtures/pdf/multipage.pdf (120 pages, outline, internal and external links)
3. tests/fixtures/pdf/mixed_sizes.pdf (portrait and landscape pages)
4. tests/fixtures/pdf/encrypted.pdf (encrypted, password: 'test')

Uses Python standard library only (no external dependencies).
"""
from __future__ import annotations

import hashlib
from pathlib import Path
import struct

FIXTURES_DIR = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "pdf"

PADDING = bytes([
    0x28, 0xBF, 0x4E, 0x5E, 0x4E, 0x75, 0x8A, 0x41,
    0x64, 0x00, 0x4E, 0x56, 0xFF, 0xFA, 0x01, 0x08,
    0x2E, 0x2E, 0x00, 0xB6, 0xD0, 0x68, 0x3E, 0x80,
    0x2F, 0x0C, 0xA9, 0xFE, 0x64, 0x53, 0x69, 0x7A,
])


def rc4(key: bytes, data: bytes) -> bytes:
    """RC4 stream cipher (Algorithm 3.1 in PDF 1.4 spec)."""
    s = list(range(256))
    j = 0
    for i in range(256):
        j = (j + s[i] + key[i % len(key)]) & 255
        s[i], s[j] = s[j], s[i]
    i = j = 0
    out = bytearray()
    for b in data:
        i = (i + 1) & 255
        j = (j + s[i]) & 255
        s[i], s[j] = s[j], s[i]
        out.append(b ^ s[(s[i] + s[j]) & 255])
    return bytes(out)


class PDFBuilder:
    def __init__(self):
        self.objects: list[bytes] = []

    def add(self, obj: bytes | str) -> int:
        if isinstance(obj, str):
            obj = obj.encode("ascii")
        self.objects.append(obj)
        return len(self.objects)

    def set(self, idx: int, obj: bytes | str) -> None:
        if isinstance(obj, str):
            obj = obj.encode("ascii")
        self.objects[idx - 1] = obj

    def reserve(self) -> int:
        self.objects.append(b"")
        return len(self.objects)

    def build(self, catalog_id: int, encrypt_id: int | None = None, file_id: bytes = b"1234567890abcdef") -> bytes:
        pdf = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
        offsets = [0]
        for i, obj in enumerate(self.objects, 1):
            offsets.append(len(pdf))
            pdf.extend(f"{i} 0 obj\n".encode("ascii"))
            pdf.extend(obj)
            pdf.extend(b"\nendobj\n")

        xref_pos = len(pdf)
        pdf.extend(f"xref\n0 {len(self.objects) + 1}\n0000000000 65535 f \n".encode("ascii"))
        for off in offsets[1:]:
            pdf.extend(f"{off:010d} 00000 n \n".encode("ascii"))

        id_hex = file_id.hex()
        enc_part = f"  /Encrypt {encrypt_id} 0 R\n" if encrypt_id else ""
        pdf.extend(
            f"trailer\n<<\n  /Size {len(self.objects) + 1}\n  /Root {catalog_id} 0 R\n{enc_part}  /ID [<{id_hex}> <{id_hex}>]\n>>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
                "ascii"
            )
        )
        return bytes(pdf)


def make_single_page() -> bytes:
    b = PDFBuilder()
    cat_id = b.reserve()
    pages_id = b.reserve()
    font_id = b.add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")

    content = b"BT /F1 20 Tf 72 720 Td (Single Page Fixture Document) Tj ET"
    stream_id = b.add(f"<< /Length {len(content)} >>\nstream\n{content.decode('ascii')}\nendstream")

    page_id = b.add(
        f"<< /Type /Page /Parent {pages_id} 0 R /MediaBox [0 0 612 792] "
        f"/Resources << /Font << /F1 {font_id} 0 R >> >> /Contents {stream_id} 0 R >>"
    )
    b.set(cat_id, f"<< /Type /Catalog /Pages {pages_id} 0 R >>")
    b.set(pages_id, f"<< /Type /Pages /Kids [{page_id} 0 R] /Count 1 >>")
    return b.build(cat_id)


def make_multipage() -> bytes:
    """120 pages, outline with nested subsections, internal and external links."""
    b = PDFBuilder()
    cat_id = b.reserve()
    pages_id = b.reserve()
    outlines_id = b.reserve()
    font_id = b.add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")

    # Reserve page IDs for all 120 pages
    page_ids = [b.reserve() for _ in range(120)]

    # Outlines:
    # Root -> Chapter 1 (page 1)
    #            -> Section 1.1 (page 10)
    #            -> Section 1.2 (page 20)
    #      -> Chapter 2 (page 60)
    #            -> Section 2.1 (page 80)
    #      -> Chapter 3 (page 120)
    c1_id = b.reserve()
    s11_id = b.reserve()
    s12_id = b.reserve()
    c2_id = b.reserve()
    s21_id = b.reserve()
    c3_id = b.reserve()

    b.set(outlines_id, f"<< /Type /Outlines /First {c1_id} 0 R /Last {c3_id} 0 R /Count 6 >>")
    b.set(
        c1_id,
        f"<< /Title (Chapter 1: Intro) /Parent {outlines_id} 0 R /Next {c2_id} 0 R "
        f"/First {s11_id} 0 R /Last {s12_id} 0 R /Count 2 /Dest [{page_ids[0]} 0 R /XYZ null null null] >>",
    )
    b.set(
        s11_id,
        f"<< /Title (Section 1.1) /Parent {c1_id} 0 R /Next {s12_id} 0 R "
        f"/Dest [{page_ids[9]} 0 R /XYZ null null null] >>",
    )
    b.set(
        s12_id,
        f"<< /Title (Section 1.2) /Parent {c1_id} 0 R /Prev {s11_id} 0 R "
        f"/Dest [{page_ids[19]} 0 R /XYZ null null null] >>",
    )
    b.set(
        c2_id,
        f"<< /Title (Chapter 2: Middle) /Parent {outlines_id} 0 R /Prev {c1_id} 0 R /Next {c3_id} 0 R "
        f"/First {s21_id} 0 R /Last {s21_id} 0 R /Count 1 /Dest [{page_ids[59]} 0 R /XYZ null null null] >>",
    )
    b.set(
        s21_id,
        f"<< /Title (Section 2.1) /Parent {c2_id} 0 R /Dest [{page_ids[79]} 0 R /XYZ null null null] >>",
    )
    b.set(
        c3_id,
        f"<< /Title (Chapter 3: End) /Parent {outlines_id} 0 R /Prev {c2_id} 0 R "
        f"/Dest [{page_ids[119]} 0 R /XYZ null null null] >>",
    )

    # Page 1 links
    # Internal link to page 60
    link_internal_id = b.add(
        f"<< /Type /Annot /Subtype /Link /Rect [72 650 300 680] "
        f"/Dest [{page_ids[59]} 0 R /XYZ null null null] /Border [0 0 1] >>"
    )
    # External link to https://example.com
    link_external_id = b.add(
        "<< /Type /Annot /Subtype /Link /Rect [72 600 300 630] "
        "/A << /S /URI /URI (https://example.com) >> /Border [0 0 1] >>"
    )
    # Mailto link
    link_mailto_id = b.add(
        "<< /Type /Annot /Subtype /Link /Rect [72 550 300 580] "
        "/A << /S /URI /URI (mailto:dialpad@example.com) >> /Border [0 0 1] >>"
    )

    for i in range(120):
        p_num = i + 1
        txt = f"BT /F1 18 Tf 72 720 Td (Multipage Test Document - Page {p_num} of 120) Tj ET"
        s_id = b.add(f"<< /Length {len(txt)} >>\nstream\n{txt}\nendstream")
        annots_part = f"/Annots [{link_internal_id} 0 R {link_external_id} 0 R {link_mailto_id} 0 R] " if i == 0 else ""
        b.set(
            page_ids[i],
            f"<< /Type /Page /Parent {pages_id} 0 R /MediaBox [0 0 612 792] {annots_part}"
            f"/Resources << /Font << /F1 {font_id} 0 R >> >> /Contents {s_id} 0 R >>",
        )

    kids_str = " ".join(f"{pid} 0 R" for pid in page_ids)
    b.set(pages_id, f"<< /Type /Pages /Kids [{kids_str}] /Count 120 >>")
    b.set(cat_id, f"<< /Type /Catalog /Pages {pages_id} 0 R /Outlines {outlines_id} 0 R >>")
    return b.build(cat_id)


def make_mixed_sizes() -> bytes:
    """Portrait and landscape pages in different standard sizes."""
    b = PDFBuilder()
    cat_id = b.reserve()
    pages_id = b.reserve()
    font_id = b.add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")

    # 4 pages: A4 portrait, A4 landscape, Letter portrait, Letter landscape
    boxes = [
        ("[0 0 595 842]", "Page 1: A4 Portrait (595 x 842)"),
        ("[0 0 842 595]", "Page 2: A4 Landscape (842 x 595)"),
        ("[0 0 612 792]", "Page 3: Letter Portrait (612 x 792)"),
        ("[0 0 792 612]", "Page 4: Letter Landscape (792 x 612)"),
    ]
    page_ids = []
    for box, desc in boxes:
        txt = f"BT /F1 16 Tf 72 500 Td ({desc}) Tj ET"
        s_id = b.add(f"<< /Length {len(txt)} >>\nstream\n{txt}\nendstream")
        p_id = b.add(
            f"<< /Type /Page /Parent {pages_id} 0 R /MediaBox {box} "
            f"/Resources << /Font << /F1 {font_id} 0 R >> >> /Contents {s_id} 0 R >>"
        )
        page_ids.append(p_id)

    kids_str = " ".join(f"{pid} 0 R" for pid in page_ids)
    b.set(pages_id, f"<< /Type /Pages /Kids [{kids_str}] /Count {len(page_ids)} >>")
    b.set(cat_id, f"<< /Type /Catalog /Pages {pages_id} 0 R >>")
    return b.build(cat_id)


def make_encrypted(password: bytes = b"test") -> bytes:
    """PDF 1.4 encrypted with standard 40-bit RC4 security handler (Revision 2)."""
    p = -4
    file_id = b"1234567890abcdef"

    def pad_pwd(pwd: bytes) -> bytes:
        if len(pwd) >= 32:
            return pwd[:32]
        return pwd + PADDING[: 32 - len(pwd)]

    # Compute O
    h_owner = hashlib.md5(pad_pwd(password)).digest()
    key_owner = h_owner[:5]
    o_val = rc4(key_owner, pad_pwd(password))

    # Compute enc_key
    m = hashlib.md5()
    m.update(pad_pwd(password))
    m.update(o_val)
    m.update(struct.pack("<i", p))
    m.update(file_id)
    enc_key = m.digest()[:5]

    # Compute U
    u_val = rc4(enc_key, PADDING)

    def obj_key(n: int) -> bytes:
        k = hashlib.md5(enc_key + struct.pack("<i", n)[:3] + struct.pack("<i", 0)[:2]).digest()
        return k[: min(16, len(enc_key) + 5)]

    b = PDFBuilder()
    cat_id = b.reserve()
    pages_id = b.reserve()
    font_id = b.reserve()
    stream_id = b.reserve()
    page_id = b.reserve()
    enc_id = b.reserve()

    # Font dict
    font_dict = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
    b.set(font_id, font_dict)

    # Content stream (encrypted)
    stream_plain = b"BT /F1 20 Tf 72 720 Td (Encrypted Document - Password is test) Tj ET"
    stream_enc = rc4(obj_key(stream_id), stream_plain)
    b.set(stream_id, b"<< /Length " + str(len(stream_enc)).encode("ascii") + b" >>\nstream\n" + stream_enc + b"\nendstream")

    b.set(
        page_id,
        f"<< /Type /Page /Parent {pages_id} 0 R /MediaBox [0 0 612 792] "
        f"/Resources << /Font << /F1 {font_id} 0 R >> >> /Contents {stream_id} 0 R >>",
    )
    b.set(pages_id, f"<< /Type /Pages /Kids [{page_id} 0 R] /Count 1 >>")
    b.set(cat_id, f"<< /Type /Catalog /Pages {pages_id} 0 R >>")
    b.set(
        enc_id,
        f"<< /Filter /Standard /V 1 /R 2 /O <{o_val.hex()}> /U <{u_val.hex()}> /P {p} >>",
    )

    return b.build(cat_id, encrypt_id=enc_id, file_id=file_id)


def main():
    FIXTURES_DIR.mkdir(parents=True, exist_ok=True)

    single = make_single_page()
    (FIXTURES_DIR / "single_page.pdf").write_bytes(single)
    print(f"Generated single_page.pdf: {len(single)} bytes")

    multi = make_multipage()
    (FIXTURES_DIR / "multipage.pdf").write_bytes(multi)
    print(f"Generated multipage.pdf: {len(multi)} bytes")

    mixed = make_mixed_sizes()
    (FIXTURES_DIR / "mixed_sizes.pdf").write_bytes(mixed)
    print(f"Generated mixed_sizes.pdf: {len(mixed)} bytes")

    enc = make_encrypted()
    (FIXTURES_DIR / "encrypted.pdf").write_bytes(enc)
    print(f"Generated encrypted.pdf: {len(enc)} bytes")


if __name__ == "__main__":
    main()
