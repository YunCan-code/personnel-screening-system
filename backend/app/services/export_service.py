from __future__ import annotations

from io import BytesIO
import unicodedata

from openpyxl import Workbook
from openpyxl.styles import Alignment

from app.models import RecommendationRecord
from app.schemas.recommendation import CandidateSummary


EXPORT_HEADERS = [
    "ID",
    "批次ID",
    "Excel行号",
    "序号",
    "推荐人",
    "推荐人单位与职务",
    "储备类别",
    "被推荐人",
    "被推荐人单位与职务",
    "职业素养定性评价",
    "职业素养定量评价",
    "专业能力定性评价",
    "专业能力定量评价",
    "创新能力定性评价",
    "创新能力定量评价",
    "管理能力定性评价",
    "管理能力定量评价",
    "职称技能定性评价",
    "职称技能定量评价",
    "岗位经历定性评价",
    "岗位经历定量评价",
    "记录人",
    "记录时间",
    "备注",
    "疑似重复",
    "创建时间",
]

CANDIDATE_SUMMARY_EXPORT_HEADERS = [
    "序号",
    "被推荐人",
    "被推荐人单位与职务",
    "储备类别",
    "推荐人数",
    "推荐人",
    "推荐人单位与职务",
    "职业素养定性汇总",
    "职业素养均分",
    "专业能力定性汇总",
    "专业能力均分",
    "创新能力定性汇总",
    "创新能力均分",
    "管理能力定性汇总",
    "管理能力均分",
    "职称技能定性汇总",
    "职称技能均分",
    "岗位经历定性汇总",
    "岗位经历均分",
    "记录人汇总",
    "备注汇总",
]


def build_export_workbook(records: list[RecommendationRecord]) -> bytes:
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "推荐基础数据"
    worksheet.append(EXPORT_HEADERS)

    for record in records:
        worksheet.append(
            [
                record.id,
                record.batch_id,
                record.row_number,
                record.sequence_number,
                record.recommender_name,
                record.recommender_org_title,
                record.reserve_category,
                record.candidate_name,
                record.candidate_org_title,
                record.prof_qual,
                record.prof_quant,
                record.comp_qual,
                record.comp_quant,
                record.innov_qual,
                record.innov_quant,
                record.manage_qual,
                record.manage_quant,
                record.title_qual,
                record.title_quant,
                record.exp_qual,
                record.exp_quant,
                record.recorder_name,
                record.recorded_at,
                record.remark,
                "是" if record.has_suspected_duplicate else "否",
                record.created_at.strftime("%Y-%m-%d %H:%M:%S"),
            ]
        )

    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def _qualitative_details_text(items: list) -> str:
    return "\n".join(f"{item.recommender_name}（{item.recommender_org_title}）：{item.text}" for item in items)


def _quantitative_details_text(items: list) -> str:
    return "\n".join(f"{item.recommender_name}（{item.recommender_org_title}）：{item.score}" for item in items)


def _display_width(value: object) -> int:
    text = "" if value is None else str(value)
    max_width = 0
    for line in text.splitlines() or [""]:
        line_width = 0
        for char in line:
            line_width += 2 if unicodedata.east_asian_width(char) in {"W", "F"} else 1
        max_width = max(max_width, line_width)
    return max_width


def _autosize_columns(worksheet, *, fixed_widths: dict[str, float] | None = None, max_width: float = 32) -> None:
    fixed_widths = fixed_widths or {}
    for column_cells in worksheet.columns:
        column_letter = column_cells[0].column_letter
        header = column_cells[0].value or ""
        if header in fixed_widths:
            worksheet.column_dimensions[column_letter].width = fixed_widths[header]
            continue

        width = max(_display_width(cell.value) for cell in column_cells) + 2
        worksheet.column_dimensions[column_letter].width = min(max(width, 10), max_width)


def build_candidate_summary_export_workbook(items: list[CandidateSummary]) -> bytes:
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "被推荐人汇总"
    worksheet.append(CANDIDATE_SUMMARY_EXPORT_HEADERS)

    for item in items:
        worksheet.append(
            [
                item.summary_index,
                item.candidate_name,
                item.candidate_org_title,
                "；".join(item.reserve_categories),
                item.recommender_count,
                "；".join(recommender.name for recommender in item.recommenders),
                "；".join(recommender.org_title for recommender in item.recommenders),
                _qualitative_details_text(item.prof.qualitative.items),
                item.prof.quantitative.average,
                _qualitative_details_text(item.comp.qualitative.items),
                item.comp.quantitative.average,
                _qualitative_details_text(item.innov.qualitative.items),
                item.innov.quantitative.average,
                _qualitative_details_text(item.manage.qualitative.items),
                item.manage.quantitative.average,
                _qualitative_details_text(item.title.qualitative.items),
                item.title.quantitative.average,
                _qualitative_details_text(item.exp.qualitative.items),
                item.exp.quantitative.average,
                "\n".join(item.recorder_names),
                "\n".join(item.remarks),
            ]
        )

    wrap_headers = {
        "职业素养定性汇总",
        "专业能力定性汇总",
        "创新能力定性汇总",
        "管理能力定性汇总",
        "职称技能定性汇总",
        "岗位经历定性汇总",
        "备注汇总",
    }
    header_index_map = {cell.value: cell.column for cell in worksheet[1]}

    for row in worksheet.iter_rows(min_row=2):
        for cell in row:
            cell.alignment = Alignment(vertical="top")

    for header in wrap_headers:
        column_index = header_index_map.get(header)
        if not column_index:
            continue
        for row in worksheet.iter_rows(min_row=2, min_col=column_index, max_col=column_index):
            row[0].alignment = Alignment(vertical="top", wrap_text=True)

    _autosize_columns(
        worksheet,
        fixed_widths={
            "职业素养定性汇总": 36,
            "专业能力定性汇总": 36,
            "创新能力定性汇总": 36,
            "管理能力定性汇总": 36,
            "职称技能定性汇总": 36,
            "岗位经历定性汇总": 36,
            "备注汇总": 40,
        },
        max_width=28,
    )

    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
