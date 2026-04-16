import {
  CalendarOutlined,
  CheckCircleOutlined,
  FileAddOutlined,
  FileDoneOutlined,
  FieldTimeOutlined,
  FundProjectionScreenOutlined,
} from "@ant-design/icons";
import { Button, Card, Form, Input, Modal, Space, Table, Tag, Typography, Upload, message } from "antd";
import type { RcFile, UploadFile, UploadProps } from "antd/es/upload/interface";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { getUploadBatches, getUploadStats, uploadWorkbook, deleteUploadBatch } from "../api/client";
import type { UploadBatchSummary, UploadResponse, UploadStatsResponse } from "../types/api";

const metricCards = [
  {
    key: "total",
    label: "已上传文件",
    accent: "累计归档",
    valueKey: "total_uploaded_files" as const,
    icon: <FileDoneOutlined />,
    className: "upload-metric-card--emerald",
  },
  {
    key: "today",
    label: "今日上传文件",
    accent: "当天新增",
    valueKey: "today_uploaded_files" as const,
    icon: <CalendarOutlined />,
    className: "upload-metric-card--gold",
  },
  {
    key: "reserved-a",
    label: "预留指标",
    accent: "待后续补充",
    value: "--",
    icon: <FundProjectionScreenOutlined />,
    className: "upload-metric-card--placeholder",
  },
  {
    key: "reserved-b",
    label: "预留指标",
    accent: "待后续补充",
    value: "--",
    icon: <FieldTimeOutlined />,
    className: "upload-metric-card--placeholder",
  },
];

const uploadStatusMeta: Record<string, { color: string; label: string }> = {
  processing: { color: "blue", label: "处理中" },
  completed: { color: "green", label: "已完成" },
  completed_with_warnings: { color: "orange", label: "有提醒" },
  failed: { color: "red", label: "失败" },
  duplicate_file: { color: "gold", label: "重复文件" },
};

export default function UploadPage() {
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<UploadResponse | null>(null);
  const [stats, setStats] = useState<UploadStatsResponse>({
    total_uploaded_files: 0,
    today_uploaded_files: 0,
  });
  const [statsLoading, setStatsLoading] = useState(true);
  const [batches, setBatches] = useState<UploadBatchSummary[]>([]);
  const [batchTotal, setBatchTotal] = useState(0);
  const [batchesLoading, setBatchesLoading] = useState(true);
  const [searchInput, setSearchInput] = useState("");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deleteBatchId, setDeleteBatchId] = useState<number | null>(null);
  const navigate = useNavigate();

  async function loadStats() {
    setStatsLoading(true);
    try {
      const latestStats = await getUploadStats();
      setStats(latestStats);
    } finally {
      setStatsLoading(false);
    }
  }

  async function loadBatches(nextPage = page, nextPageSize = pageSize, nextKeyword = keyword) {
    setBatchesLoading(true);
    try {
      const response = await getUploadBatches({
        keyword: nextKeyword || undefined,
        skip: (nextPage - 1) * nextPageSize,
        limit: nextPageSize,
      });
      setBatches(response.items);
      setBatchTotal(response.total);
    } finally {
      setBatchesLoading(false);
    }
  }

  useEffect(() => {
    loadStats();
  }, []);

  useEffect(() => {
    loadBatches(page, pageSize, keyword);
  }, [page, pageSize, keyword]);

  const uploadProps: UploadProps = {
    maxCount: 1,
    beforeUpload: (nextFile) => {
      setFile(nextFile as RcFile);
      return false;
    },
    onRemove: () => setFile(null),
    accept: ".xlsx",
    fileList: file
      ? [
          {
            uid: file.name,
            name: file.name,
            status: "done",
          } as UploadFile,
        ]
      : [],
  };

  async function handleSubmit() {
    if (!file) {
      message.warning("请先选择一个 xlsx 文件");
      return;
    }

    setSubmitting(true);
    try {
      const result = await uploadWorkbook(file);
      setLastResult(result);
      message.success(result.message);
      await Promise.all([loadStats(), loadBatches(1, pageSize, keyword)]);
      setPage(1);
    } catch (error) {
      message.error("上传失败，请检查后端服务是否已启动");
    } finally {
      setSubmitting(false);
    }
  }

  function handleDelete(batchId: number) {
    setDeleteBatchId(batchId);
    setDeleteModalVisible(true);
  }

  async function handleDeleteConfirm() {
    if (deleteBatchId) {
      try {
        await deleteUploadBatch(deleteBatchId);
        message.success("文件删除成功");
        await Promise.all([loadStats(), loadBatches(page, pageSize, keyword)]);
      } catch (error) {
        message.error("删除失败，请检查后端服务是否已启动");
      } finally {
        setDeleteModalVisible(false);
        setDeleteBatchId(null);
      }
    }
  }

  function handleDeleteCancel() {
    setDeleteModalVisible(false);
    setDeleteBatchId(null);
  }

  return (
    <div className="page-stack">
      <Card className="hero-card">
        <Space direction="vertical" size="large" style={{ width: "100%" }}>
          <div>
            <Typography.Title level={2} style={{ marginTop: 0, marginBottom: 8, color: "white" }}>
              推荐人基础数据汇总
            </Typography.Title>
            <Typography.Paragraph style={{ maxWidth: 720, marginBottom: 0, color: "rgba(255,255,255,0.86)" }}>
              支持固定模板 Excel 上传、文件级查重、业务级查重、导入追溯和结构化查询。
            </Typography.Paragraph>
          </div>
        </Space>
      </Card>

      <div className="upload-metrics-grid">
        {metricCards.map((card) => (
          <Card
            key={card.key}
            className={`upload-metric-card surface-card ${card.className}`}
            bordered={false}
            loading={card.valueKey ? statsLoading : false}
          >
            <div className="upload-metric-layout">
              <span className="upload-metric-icon">{card.icon}</span>
              <div className="upload-metric-copy">
                <Typography.Text className="upload-metric-label">{card.label}</Typography.Text>
                <div className="upload-metric-value-row">
                  <Typography.Title level={2} className="upload-metric-value">
                    {card.valueKey ? stats[card.valueKey] : card.value}
                  </Typography.Title>
                  <Typography.Text className="upload-metric-accent">{card.accent}</Typography.Text>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <Card className="surface-card" title="上传 Excel">
        <Form layout="vertical">
          <Form.Item>
            <Upload.Dragger {...uploadProps}>
              <p className="ant-upload-drag-icon">
                <FileAddOutlined />
              </p>
              <p className="ant-upload-text">点击或拖拽 `.xlsx` 到这里</p>
              <p className="ant-upload-hint">系统会先做文件哈希查重，再做按推荐记录的业务查重。</p>
            </Upload.Dragger>
          </Form.Item>
          <Button type="primary" size="large" loading={submitting} onClick={handleSubmit}>
            开始上传与分析
          </Button>
        </Form>
      </Card>

      <Card
        className="surface-card"
        title="已上传文件"
        extra={
          <Input.Search
            allowClear
            placeholder="按文件名模糊查找"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onSearch={(value) => {
              const nextKeyword = value.trim();
              setPage(1);
              setKeyword(nextKeyword);
            }}
            style={{ width: 280 }}
          />
        }
      >
        <Table
          rowKey="id"
          loading={batchesLoading}
          dataSource={batches}
          pagination={{
            current: page,
            pageSize,
            total: batchTotal,
            showSizeChanger: true,
            showTotal: (total) => `共 ${total} 个文件`,
            onChange: (nextPage, nextPageSize) => {
              setPage(nextPage);
              setPageSize(nextPageSize);
            },
          }}
          locale={{ emptyText: keyword ? "没有找到匹配的文件" : "还没有上传文件" }}
          scroll={{ x: 'max-content' }}
          columns={[
            {
              title: "文件名",
              dataIndex: "file_name",
              render: (value: string, item: UploadBatchSummary) => <Link to={`/uploads/${item.id}`}>{value}</Link>,
            },
            {
              title: "上传时间",
              dataIndex: "uploaded_at",
              width: 200,
              render: (value: string) => value.replace("T", " ").slice(0, 19),
            },
            {
              title: "状态",
              dataIndex: "status",
              width: 150,
              render: (value: string, item: UploadBatchSummary) => {
                const meta = uploadStatusMeta[value] || { color: "default", label: value };
                let tooltip = meta.label;
                
                if (value === "completed") {
                  tooltip = `已完成，共${item.total_rows}条记录，全部成功插入`;
                } else if (value === "completed_with_warnings") {
                  tooltip = `已完成，共${item.total_rows}条记录，插入${item.inserted_rows}条，精确重复${item.exact_duplicate_rows}条，可疑重复${item.suspected_duplicate_rows}条，失败${item.failed_rows}条`;
                } else if (value === "failed") {
                  tooltip = `处理失败: ${item.error_message || "未知错误"}`;
                } else if (value === "duplicate_file") {
                  tooltip = `文件重复，重复于批次 ${item.duplicate_of_batch_id}`;
                }
                
                return (
                  <Link to={`/uploads/${item.id}`} style={{ textDecoration: 'none' }}>
                    <Tag color={meta.color} title={tooltip} style={{ cursor: 'pointer' }}>
                      {meta.label}
                    </Tag>
                  </Link>
                );
              },
            },
            {
              title: "操作",
              key: "action",
              width: 80,
              render: (_: any, item: UploadBatchSummary) => (
                <Button danger size="small" onClick={() => handleDelete(item.id)}>
                  删除
                </Button>
              ),
            },
          ]}
        />
      </Card>

      {lastResult ? (
        <Card className="surface-card" title="最近一次导入结果">
          <Space direction="vertical">
            <Typography.Text>
              批次 ID：<strong>{lastResult.batch_id}</strong>
            </Typography.Text>
            <Typography.Text>
              处理状态：<strong>{lastResult.status}</strong>
            </Typography.Text>
            <Typography.Text>
              判定结果：{lastResult.duplicate_file ? "文件重复上传，已拦截" : "已进入批次结果页查看明细"}
            </Typography.Text>
            <Button icon={<CheckCircleOutlined />} onClick={() => navigate(`/uploads/${lastResult.batch_id}`)}>
              打开批次详情
            </Button>
          </Space>
        </Card>
      ) : null}

      <Modal
        title="删除确认"
        open={deleteModalVisible}
        onOk={handleDeleteConfirm}
        onCancel={handleDeleteCancel}
        okText="确定"
        cancelText="取消"
      >
        <p>确定要删除这个文件吗？删除后将同时移除数据库中的相关数据。</p>
      </Modal>
    </div>
  );
}
