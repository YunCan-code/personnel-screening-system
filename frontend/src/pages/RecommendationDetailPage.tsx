import { Card, Descriptions, Divider, Space, Tag, Typography } from "antd";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { getRecommendationDetail } from "../api/client";
import type { RecommendationDetail } from "../types/api";

export default function RecommendationDetailPage() {
  const { recordId } = useParams();
  const [detail, setDetail] = useState<RecommendationDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!recordId) return;
    setLoading(true);
    getRecommendationDetail(recordId)
      .then(setDetail)
      .finally(() => setLoading(false));
  }, [recordId]);

  return (
    <Card className="surface-card" loading={loading}>
      {detail ? (
        <Space direction="vertical" size="large" style={{ width: "100%" }}>
          <div>
            <Typography.Title level={3} style={{ marginBottom: 8 }}>
              推荐记录 #{detail.id}
            </Typography.Title>
            <Tag color={detail.has_suspected_duplicate ? "orange" : "green"}>
              {detail.has_suspected_duplicate ? "疑似重复" : "正常记录"}
            </Tag>
          </div>

          <Descriptions bordered size="small" column={2}>
            <Descriptions.Item label="被推荐人">{detail.candidate_name}</Descriptions.Item>
            <Descriptions.Item label="被推荐人单位与职务">{detail.candidate_org_title}</Descriptions.Item>
            <Descriptions.Item label="储备类别">{detail.reserve_category}</Descriptions.Item>
            <Descriptions.Item label="推荐人">{detail.recommender_name}</Descriptions.Item>
            <Descriptions.Item label="推荐人单位与职务">{detail.recommender_org_title}</Descriptions.Item>
            <Descriptions.Item label="记录人">{detail.recorder_name || "-"}</Descriptions.Item>
            <Descriptions.Item label="记录时间">{detail.recorded_at || "-"}</Descriptions.Item>
            <Descriptions.Item label="备注">{detail.remark || "-"}</Descriptions.Item>
            <Descriptions.Item label="来源批次">
              <Link to={`/uploads/${detail.batch.id}`}>#{detail.batch.id}</Link>
            </Descriptions.Item>
            <Descriptions.Item label="Excel 行号">{detail.row_number}</Descriptions.Item>
          </Descriptions>

          <Divider orientation="left">原始快照</Divider>
          {detail.snapshot ? (
            <>
              <Typography.Paragraph>
                快照状态：<Tag>{detail.snapshot.status}</Tag>
              </Typography.Paragraph>
              <pre className="json-box">{JSON.stringify(detail.snapshot.raw_data, null, 2)}</pre>
            </>
          ) : (
            <Typography.Text type="secondary">当前记录没有可展示的快照。</Typography.Text>
          )}
        </Space>
      ) : null}
    </Card>
  );
}
