from __future__ import annotations

from dataclasses import dataclass
from io import BytesIO

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.worksheet import Worksheet

from app.services.normalization import normalize_datetime_value, normalize_text


EXPECTED_HEADERS = {
    "A1": "序号",
    "B1": "推荐人",
    "C1": "推荐人单位与职务",
    "D1": "储备类别",
    "E1": "被推荐人",
    "F1": "被推荐人单位与职务",
    "G1": "六维核心能力",
    "S1": "记录人",
    "T1": "记录时间",
    "U1": "备注",
    "G2": "职业素养",
    "I2": "专业能力",
    "K2": "创新能力",
    "M2": "管理能力",
    "O2": "职称技能",
    "Q2": "岗位经历",
}

ABILITY_FIELD_MAP = {
    "G": "职业素养_定性评价",
    "H": "职业素养_定量评价",
    "I": "专业能力_定性评价",
    "J": "专业能力_定量评价",
    "K": "创新能力_定性评价",
    "L": "创新能力_定量评价",
    "M": "管理能力_定性评价",
    "N": "管理能力_定量评价",
    "O": "职称技能_定性评价",
    "P": "职称技能_定量评价",
    "Q": "岗位经历_定性评价",
    "R": "岗位经历_定量评价",
}

CORE_FIELD_MAP = {
    "A": "sequence_number",
    "B": "recommender_name",
    "C": "recommender_org_title",
    "D": "reserve_category",
    "E": "candidate_name",
    "F": "candidate_org_title",
    "S": "recorder_name",
    "T": "recorded_at",
    "U": "remark",
}


class TemplateValidationError(ValueError):
    pass


@dataclass
class ParsedRow:
    row_number: int
    raw_data: dict
    normalized_data: dict


def _build_merged_lookup(ws: Worksheet) -> dict[tuple[int, int], object]:
    merged_lookup: dict[tuple[int, int], object] = {}
    for merged_range in ws.merged_cells.ranges:
        min_col, min_row, max_col, max_row = merged_range.bounds
        top_left_value = ws.cell(min_row, min_col).value
        for row_idx in range(min_row, max_row + 1):
            for col_idx in range(min_col, max_col + 1):
                merged_lookup[(row_idx, col_idx)] = top_left_value
    return merged_lookup


def _cell_value(ws: Worksheet, merged_lookup: dict[tuple[int, int], object], row: int, col: int):
    value = ws.cell(row=row, column=col).value
    if value is None and (row, col) in merged_lookup:
        return merged_lookup[(row, col)]
    return value


def _validate_template(ws: Worksheet, merged_lookup: dict[tuple[int, int], object]) -> None:
    for cell_ref, expected in EXPECTED_HEADERS.items():
        col_letter = cell_ref[0]
        row_idx = int(cell_ref[1:])
        col_idx = ord(col_letter) - ord("A") + 1
        actual = _cell_value(ws, merged_lookup, row_idx, col_idx)
        if normalize_text(actual) != expected:
            raise TemplateValidationError(f"模板校验失败：{cell_ref} 期望为 {expected}，实际为 {actual!r}")


def parse_excel(file_bytes: bytes) -> list[ParsedRow]:
    wb = load_workbook(BytesIO(file_bytes), data_only=False)
    if len(wb.worksheets) != 1:
        raise TemplateValidationError("当前仅支持单工作表模板")

    ws = wb.worksheets[0]
    merged_lookup = _build_merged_lookup(ws)
    _validate_template(ws, merged_lookup)

    parsed_rows: list[ParsedRow] = []
    for row_idx in range(4, ws.max_row + 1):
        row_values = [_cell_value(ws, merged_lookup, row_idx, col_idx) for col_idx in range(1, 22)]
        if all(value in (None, "") for value in row_values):
            continue

        raw_data: dict[str, object] = {}
        normalized_data: dict[str, str] = {}

        for col_letter, field_name in CORE_FIELD_MAP.items():
            col_idx = ord(col_letter) - ord("A") + 1
            value = _cell_value(ws, merged_lookup, row_idx, col_idx)
            raw_data[field_name] = value
            if field_name == "recorded_at":
                normalized_data[field_name] = normalize_datetime_value(value)
            else:
                normalized_data[field_name] = normalize_text(value)

        raw_data["abilities"] = {
            field_name: _cell_value(ws, merged_lookup, row_idx, ord(col_letter) - ord("A") + 1)
            for col_letter, field_name in ABILITY_FIELD_MAP.items()
        }
        raw_data["column_values"] = {
            get_column_letter(col_idx): _cell_value(ws, merged_lookup, row_idx, col_idx)
            for col_idx in range(1, 22)
        }

        parsed_rows.append(ParsedRow(row_number=row_idx, raw_data=raw_data, normalized_data=normalized_data))

    if not parsed_rows:
        raise TemplateValidationError("模板识别成功，但没有发现任何数据行")

    return parsed_rows
