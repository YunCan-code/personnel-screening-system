from pathlib import Path

from app.services.excel_parser import parse_excel


SAMPLE_FILE = Path(__file__).resolve().parents[2] / "样例文档" / "新建文档.xlsx"


def test_parse_excel_reads_expected_rows():
    rows = parse_excel(SAMPLE_FILE.read_bytes())

    assert len(rows) == 6
    assert rows[0].row_number == 4
    assert rows[0].normalized_data["recommender_name"] == "张三"
    assert rows[1].normalized_data["reserve_category"] == "四级正职"
    assert rows[3].normalized_data["reserve_category"] == "四级副职"
    assert rows[5].normalized_data["reserve_category"] == "五级职员"
