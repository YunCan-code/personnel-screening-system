import { DownloadOutlined, EyeOutlined, SearchOutlined } from "@ant-design/icons";
import { Button, Card, DatePicker, Form, Input, Space, Table, Tag } from "antd";
import dayjs from "dayjs";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { buildExportUrl, getRecommendations, getRecommendationStats } from "../api/client";
import type { RecommendationStatsResponse, RecommendationSummary } from "../types/api";

interface FilterState {
  candidate_name?: string;
  recommender_name?: string;
  reserve_category?: string;
  recorded_from?: string;
  recorded_to?: string;
}

export default function RecommendationListPage() {
  const [items, setItems] = useState<RecommendationSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState<FilterState>({});
  const [stats, setStats] = useState<RecommendationStatsResponse | null>(null);

  async function loadData(nextFilters: FilterState = filters) {
    setLoading(true);
    try {
      const response = await getRecommendations({ ...nextFilters, skip: 0, limit: 50 });
      setItems(response.items);
      setTotal(response.total);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData({});
    getRecommendationStats().then(setStats).catch(console.error);
  }, []);

  return (
    <div className="page-stack">
      <div className="upload-metrics-grid">
        <Card className="upload-metric-card upload-metric-card--emerald" bordered={false}>
          <div className="upload-metric-layout">
            <div className="upload-metric-icon">
              <span>👥</span>
            </div>
            <div className="upload-metric-copy">
              <span className="upload-metric-label">被推荐人数量 (去重)</span>
              <div className="upload-metric-value-row">
                <span className="upload-metric-value">{stats?.unique_candidates || 0}</span>
              </div>
            </div>
          </div>
        </Card>

        <Card className="upload-metric-card upload-metric-card--gold" bordered={false}>
          <div className="upload-metric-layout">
            <div className="upload-metric-icon">
              <span>💼</span>
            </div>
            <div className="upload-metric-copy">
              <span className="upload-metric-label">推荐人数量</span>
              <div className="upload-metric-value-row">
                <span className="upload-metric-value">{stats?.unique_recommenders || 0}</span>
              </div>
            </div>
          </div>
        </Card>

        <Card className="upload-metric-card upload-metric-card--placeholder" bordered={false}>
          <div className="upload-metric-layout">
            <div className="upload-metric-icon">
              <span>📊</span>
            </div>
            <div className="upload-metric-copy">
              <span className="upload-metric-label">备用指标卡1</span>
              <div className="upload-metric-value-row">
                <span className="upload-metric-value">{stats?.metric_3 || 0}</span>
              </div>
            </div>
          </div>
        </Card>

        <Card className="upload-metric-card upload-metric-card--placeholder" bordered={false}>
          <div className="upload-metric-layout">
            <div className="upload-metric-icon">
              <span>📈</span>
            </div>
            <div className="upload-metric-copy">
              <span className="upload-metric-label">备用指标卡2</span>
              <div className="upload-metric-value-row">
                <span className="upload-metric-value">{stats?.metric_4 || 0}</span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <Card className="surface-card" title={`人员信息（共 ${total} 条）`}>
        <Form
          layout="vertical"
          style={{ marginBottom: 16 }}
          onFinish={(values) => {
            const nextFilters = {
              candidate_name: values.candidate_name,
              recommender_name: values.recommender_name,
              reserve_category: values.reserve_category,
              recorded_from: values.recorded_range?.[0] ? dayjs(values.recorded_range[0]).format("YYYY-MM-DD 00:00:00") : undefined,
              recorded_to: values.recorded_range?.[1] ? dayjs(values.recorded_range[1]).format("YYYY-MM-DD 23:59:59") : undefined,
            };
            setFilters(nextFilters);
            loadData(nextFilters);
          }}
        >
          <div className="filters-grid">
            <Form.Item label="被推荐人" name="candidate_name">
              <Input placeholder="按被推荐人模糊搜索" />
            </Form.Item>
            <Form.Item label="推荐人" name="recommender_name">
              <Input placeholder="按推荐人模糊搜索" />
            </Form.Item>
            <Form.Item label="储备类别" name="reserve_category">
              <Input placeholder="如：四级副职" />
            </Form.Item>
            <Form.Item label="记录时间" name="recorded_range">
              <DatePicker.RangePicker style={{ width: "100%" }} />
            </Form.Item>
            <Form.Item label=" ">
              <Space>
                <Button type="primary" icon={<SearchOutlined />} htmlType="submit">
                  查询
                </Button>
                <Button icon={<DownloadOutlined />} href={buildExportUrl(filters)} target="_blank">
                  导出结果
                </Button>
              </Space>
            </Form.Item>
          </div>
        </Form>

        <Table
          rowKey="id"
          dataSource={items}
          loading={loading}
          pagination={{ pageSize: 10 }}
          columns={[
            {
              title: "序号",
              key: "index",
              width: 80,
              render: (_, __, index) => index + 1,
            },
            { title: "被推荐人", dataIndex: "candidate_name" },
            { title: "被推荐人单位与职务", dataIndex: "candidate_org_title" },
            { title: "储备类别", dataIndex: "reserve_category" },
            { title: "推荐人", dataIndex: "recommender_name" },
            { title: "推荐人单位与职务", dataIndex: "recommender_org_title" },
            { title: "记录时间", dataIndex: "recorded_at", render: (value?: string) => value || "-" },
            {
              title: "状态",
              dataIndex: "has_suspected_duplicate",
              render: (value: boolean) => <Tag color={value ? "orange" : "green"}>{value ? "疑似重复" : "正常"}</Tag>,
            },
            {
              title: "操作",
              render: (_, item) => (
                <Link to={`/recommendations/${item.id}`}>
                  <Button type="link" icon={<EyeOutlined />}>
                    查看
                  </Button>
                </Link>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
