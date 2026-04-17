import { Alert, Card, Descriptions, List, Space, Statistic, Table, Tag, Typography } from "antd";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { getBatchDetail } from "../api/client";
import type { UploadBatchDetail } from "../types/api";

const statusColor: Record<string, string> = {
  completed: "green",
  completed_with_warnings: "orange",
  failed: "red",
  duplicate_file: "gold",
  processing: "blue",
  inserted: "green",
  inserted_with_warning: "orange",
  exact_duplicate: "red",
  failed_row: "red",
};

const statusLabel: Record<string, string> = {
  inserted: "已插入",
  inserted_with_warning: "已插入（疑似重名）",
  exact_duplicate: "精确重复",
  failed: "校验失败",
  failed_row: "校验失败",
};

export default function BatchDetailPage() {
  const { batchId } = useParams();
  const [batch, setBatch] = useState<UploadBatchDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!batchId) return;
    setLoading(true);
    getBatchDetail(batchId)
      .then(setBatch)
      .finally(() => setLoading(false));
  }, [batchId]);

  return (
    <div className="page-stack">
      <Card className="surface-card" style={{ minWidth: 0 }} loading={loading}>
        {batch ? (
          <Space direction="vertical" size="large" style={{ width: "100%" }}>
            <div>
              <Typography.Title level={3}>批次 #{batch.id}</Typography.Title>
              <Typography.Paragraph>
                文件：<strong>{batch.file_name}</strong>，状态：<Tag color={statusColor[batch.status] || "blue"}>{batch.status}</Tag>
              </Typography.Paragraph>
            </div>

            {batch.duplicate_of ? (
              <Alert
                type="warning"
                showIcon
                message="该文件已被识别为重复上传"
                description={
                  <span>
                    原始批次为 <Link to={`/uploads/${batch.duplicate_of.id}`}>#{batch.duplicate_of.id}</Link>，文件名为 {batch.duplicate_of.file_name}
                  </span>
                }
              />
            ) : null}

            <div className="stat-grid">
              <Statistic title="识别总行数" value={batch.total_rows} />
              <Statistic title="新增记录" value={batch.inserted_rows} />
              <Statistic title="精确重复" value={batch.exact_duplicate_rows} />
              <Statistic title="疑似重名" value={batch.suspected_duplicate_rows} />
              <Statistic title="失败行" value={batch.failed_rows} />
            </div>

            <Descriptions bordered size="small" column={2}>
              <Descriptions.Item label="文件哈希">{batch.file_hash}</Descriptions.Item>
              <Descriptions.Item label="模板版本">{batch.template_version}</Descriptions.Item>
              <Descriptions.Item label="上传人">{batch.uploader || "-"}</Descriptions.Item>
              <Descriptions.Item label="上传时间">{batch.uploaded_at}</Descriptions.Item>
              <Descriptions.Item label="完成时间">{batch.completed_at || "-"}</Descriptions.Item>
              <Descriptions.Item label="错误信息">{batch.error_message || "-"}</Descriptions.Item>
            </Descriptions>
          </Space>
        ) : null}
      </Card>

      <Card className="surface-card" title="导入明细" style={{ minWidth: 0 }} styles={{ body: { overflowX: 'auto', padding: 0 } }}>
        <div style={{ width: '100%', overflow: 'hidden' }}>
          <Table
            rowKey="id"
            loading={loading}
            dataSource={batch?.snapshots || []}
            pagination={{ pageSize: 10 }}
            scroll={{ x: 'max-content' }}
          columns={[
            { title: "行号", dataIndex: "row_number", width: 80 },
            {
              title: "处理结果",
              dataIndex: "status",
              width: 120,
              render: (value: string) => <Tag color={statusColor[value] || "blue"}>{statusLabel[value] || value}</Tag>,
            },
            {
              title: "推荐人",
              dataIndex: "recommender_name",
              width: 150,
              render: (_, item) => String(item.raw_data?.recommender_name ?? "-"),
            },
            {
              title: "推荐人单位职务",
              dataIndex: "recommender_org_title",
              width: 200,
              render: (_, item) => String(item.raw_data?.recommender_org_title ?? "-"),
            },
            {
              title: "被推荐人",
              dataIndex: "candidate_name",
              width: 150,
              render: (_, item) => String(item.raw_data?.candidate_name ?? "-"),
            },
            {
              title: "被推荐人单位职务",
              dataIndex: "candidate_org_title",
              width: 200,
              render: (_, item) => String(item.raw_data?.candidate_org_title ?? "-"),
            },
            {
              title: "储备类别",
              dataIndex: "reserve_category",
              width: 120,
              render: (_, item) => String(item.raw_data?.reserve_category ?? "-"),
            },
            {
              title: "职业素养定性评价",
              dataIndex: "prof_qual",
              width: 130,
              render: (_, item) => String(item.raw_data?.prof_qual || "-"),
            },
            {
              title: "职业素养定量评价",
              dataIndex: "prof_quant",
              width: 130,
              render: (_, item) => String(item.raw_data?.prof_quant || "-"),
            },
            {
              title: "专业能力定性评价",
              dataIndex: "comp_qual",
              width: 130,
              render: (_, item) => String(item.raw_data?.comp_qual || "-"),
            },
            {
              title: "专业能力定量评价",
              dataIndex: "comp_quant",
              width: 130,
              render: (_, item) => String(item.raw_data?.comp_quant || "-"),
            },
            {
              title: "创新能力定性评价",
              dataIndex: "innov_qual",
              width: 130,
              render: (_, item) => String(item.raw_data?.innov_qual || "-"),
            },
            {
              title: "创新能力定量评价",
              dataIndex: "innov_quant",
              width: 130,
              render: (_, item) => String(item.raw_data?.innov_quant || "-"),
            },
            {
              title: "管理能力定性评价",
              dataIndex: "manage_qual",
              width: 130,
              render: (_, item) => String(item.raw_data?.manage_qual || "-"),
            },
            {
              title: "管理能力定量评价",
              dataIndex: "manage_quant",
              width: 130,
              render: (_, item) => String(item.raw_data?.manage_quant || "-"),
            },
            {
              title: "职称技能定性评价",
              dataIndex: "title_qual",
              width: 130,
              render: (_, item) => String(item.raw_data?.title_qual || "-"),
            },
            {
              title: "职称技能定量评价",
              dataIndex: "title_quant",
              width: 130,
              render: (_, item) => String(item.raw_data?.title_quant || "-"),
            },
            {
              title: "岗位经历定性评价",
              dataIndex: "exp_qual",
              width: 130,
              render: (_, item) => String(item.raw_data?.exp_qual || "-"),
            },
            {
              title: "岗位经历定量评价",
              dataIndex: "exp_quant",
              width: 130,
              render: (_, item) => String(item.raw_data?.exp_quant || "-"),
            },
            {
              title: "记录人",
              dataIndex: "recorder_name",
              width: 120,
              render: (_, item) => String(item.raw_data?.recorder_name ?? "-"),
            },
            {
              title: "记录时间",
              dataIndex: "recorded_at",
              width: 180,
              render: (_, item) => String(item.raw_data?.recorded_at ?? "-"),
            },
            {
              title: "说明",
              dataIndex: "description",
              render: (_, item) =>
                item.failure_reason ||
                (item.exact_duplicate_record_id ? `重复于记录 #${item.exact_duplicate_record_id}` : item.suspected_match_ids?.length ? `疑似重名：${item.suspected_match_ids.join(", ")}` : "已入库"),
            },
          ]}
          expandable={{
            expandedRowRender: (item) => (
              <div style={{ padding: '16px' }}>
                <Typography.Title level={5}>详细信息</Typography.Title>
                <Descriptions bordered size="small" column={2}>
                  <Descriptions.Item label="序号">{String(item.raw_data?.sequence_number ?? "-")}</Descriptions.Item>
                  <Descriptions.Item label="推荐人">{String(item.raw_data?.recommender_name ?? "-")}</Descriptions.Item>
                  <Descriptions.Item label="推荐人单位职务">{String(item.raw_data?.recommender_org_title ?? "-")}</Descriptions.Item>
                  <Descriptions.Item label="被推荐人">{String(item.raw_data?.candidate_name ?? "-")}</Descriptions.Item>
                  <Descriptions.Item label="被推荐人单位职务">{String(item.raw_data?.candidate_org_title ?? "-")}</Descriptions.Item>
                  <Descriptions.Item label="储备类别">{String(item.raw_data?.reserve_category ?? "-")}</Descriptions.Item>
                  <Descriptions.Item label="职业素养定性评价">{String(item.raw_data?.prof_qual || "-")}</Descriptions.Item>
                  <Descriptions.Item label="职业素养定量评价">{String(item.raw_data?.prof_quant || "-")}</Descriptions.Item>
                  <Descriptions.Item label="专业能力定性评价">{String(item.raw_data?.comp_qual || "-")}</Descriptions.Item>
                  <Descriptions.Item label="专业能力定量评价">{String(item.raw_data?.comp_quant || "-")}</Descriptions.Item>
                  <Descriptions.Item label="创新能力定性评价">{String(item.raw_data?.innov_qual || "-")}</Descriptions.Item>
                  <Descriptions.Item label="创新能力定量评价">{String(item.raw_data?.innov_quant || "-")}</Descriptions.Item>
                  <Descriptions.Item label="管理能力定性评价">{String(item.raw_data?.manage_qual || "-")}</Descriptions.Item>
                  <Descriptions.Item label="管理能力定量评价">{String(item.raw_data?.manage_quant || "-")}</Descriptions.Item>
                  <Descriptions.Item label="职称技能定性评价">{String(item.raw_data?.title_qual || "-")}</Descriptions.Item>
                  <Descriptions.Item label="职称技能定量评价">{String(item.raw_data?.title_quant || "-")}</Descriptions.Item>
                  <Descriptions.Item label="岗位经历定性评价">{String(item.raw_data?.exp_qual || "-")}</Descriptions.Item>
                  <Descriptions.Item label="岗位经历定量评价">{String(item.raw_data?.exp_quant || "-")}</Descriptions.Item>
                  <Descriptions.Item label="记录人">{String(item.raw_data?.recorder_name ?? "-")}</Descriptions.Item>
                  <Descriptions.Item label="记录时间">{String(item.raw_data?.recorded_at ?? "-")}</Descriptions.Item>
                  <Descriptions.Item label="备注" span={2}>{String(item.raw_data?.remark ?? "-")}</Descriptions.Item>
                </Descriptions>
                
                <div style={{ marginTop: '16px' }}>
                  <Typography.Title level={5}>原始数据</Typography.Title>
                  <pre style={{ backgroundColor: '#f5f5f5', padding: '16px', borderRadius: '4px', overflow: 'auto' }}>
                    {JSON.stringify(item.raw_data, null, 2)}
                  </pre>
                </div>
              </div>
            ),
          }}
        />
        </div>
      </Card>
    </div>
  );
}
