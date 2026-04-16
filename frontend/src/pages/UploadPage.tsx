import {
  CalendarOutlined,
  CheckCircleOutlined,
  FileAddOutlined,
  FileDoneOutlined,
  FieldTimeOutlined,
  FundProjectionScreenOutlined,
} from "@ant-design/icons";
import { Button, Card, Form, Space, Typography, Upload, message } from "antd";
import type { RcFile, UploadFile, UploadProps } from "antd/es/upload/interface";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { getUploadStats, uploadWorkbook } from "../api/client";
import type { UploadResponse, UploadStatsResponse } from "../types/api";

export default function UploadPage() {
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<UploadResponse | null>(null);
  const [stats, setStats] = useState<UploadStatsResponse>({
    total_uploaded_files: 0,
    today_uploaded_files: 0,
  });
  const [statsLoading, setStatsLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    setStatsLoading(true);
    getUploadStats()
      .then(setStats)
      .finally(() => setStatsLoading(false));
  }, []);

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
      const latestStats = await getUploadStats();
      setStats(latestStats);
      navigate(`/uploads/${result.batch_id}`);
    } catch (error) {
      message.error("上传失败，请检查后端服务是否已启动");
    } finally {
      setSubmitting(false);
    }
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
        <Card className="upload-metric-card upload-metric-card--emerald surface-card" bordered={false} loading={statsLoading}>
          <div className="upload-metric-top">
            <span className="upload-metric-icon">
              <FileDoneOutlined />
            </span>
            <Typography.Text className="upload-metric-label">已上传文件</Typography.Text>
          </div>
          <Typography.Title level={2} className="upload-metric-value">
            {stats.total_uploaded_files}
          </Typography.Title>
        </Card>
        <Card className="upload-metric-card upload-metric-card--gold surface-card" bordered={false} loading={statsLoading}>
          <div className="upload-metric-top">
            <span className="upload-metric-icon">
              <CalendarOutlined />
            </span>
            <Typography.Text className="upload-metric-label">今日上传文件</Typography.Text>
          </div>
          <Typography.Title level={2} className="upload-metric-value">
            {stats.today_uploaded_files}
          </Typography.Title>
        </Card>
        <Card className="upload-metric-card surface-card upload-metric-card--placeholder" bordered={false}>
          <div className="upload-metric-top">
            <span className="upload-metric-icon">
              <FundProjectionScreenOutlined />
            </span>
            <Typography.Text className="upload-metric-label">预留指标</Typography.Text>
          </div>
          <Typography.Title level={2} className="upload-metric-value">
            --
          </Typography.Title>
        </Card>
        <Card className="upload-metric-card surface-card upload-metric-card--placeholder" bordered={false}>
          <div className="upload-metric-top">
            <span className="upload-metric-icon">
              <FieldTimeOutlined />
            </span>
            <Typography.Text className="upload-metric-label">预留指标</Typography.Text>
          </div>
          <Typography.Title level={2} className="upload-metric-value">
            --
          </Typography.Title>
        </Card>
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
    </div>
  );
}
