from __future__ import annotations

from io import BytesIO

from openpyxl import Workbook

from app.models import RecommendationRecord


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
