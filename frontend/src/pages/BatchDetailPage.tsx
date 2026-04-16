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
      <Card className="surface-card" loading={loading}>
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
              <Statistic title="疑似重复" value={batch.suspected_duplicate_rows} />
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

      <Card className="surface-card" title="导入明细">
        <Table
          rowKey="id"
          loading={loading}
          dataSource={batch?.snapshots || []}
          pagination={{ pageSize: 10 }}
          columns={[
            { title: "行号", dataIndex: "row_number", width: 80 },
            {
              title: "处理结果",
              dataIndex: "status",
              width: 180,
              render: (value: string) => <Tag color={statusColor[value] || "blue"}>{value}</Tag>,
            },
            {
              title: "被推荐人",
              render: (_, item) => String(item.raw_data?.candidate_name ?? "-"),
            },
            {
              title: "储备类别",
              render: (_, item) => String(item.raw_data?.reserve_category ?? "-"),
            },
            {
              title: "说明",
              render: (_, item) =>
                item.failure_reason ||
                (item.exact_duplicate_record_id ? `重复于记录 #${item.exact_duplicate_record_id}` : item.suspected_match_ids?.length ? `疑似重复：${item.suspected_match_ids.join(", ")}` : "已入库"),
            },
          ]}
          expandable={{
            expandedRowRender: (item) => (
              <List
                size="small"
                dataSource={[
                  `推荐人：${String(item.raw_data?.recommender_name ?? "-")}`,
                  `单位与职务：${String(item.raw_data?.recommender_org_title ?? "-")}`,
                  `被推荐人单位与职务：${String(item.raw_data?.candidate_org_title ?? "-")}`,
                  `备注：${String(item.raw_data?.remark ?? "-")}`,
                ]}
                renderItem={(entry) => <List.Item>{entry}</List.Item>}
              />
            ),
          }}
        />
      </Card>
    </div>
  );
}
