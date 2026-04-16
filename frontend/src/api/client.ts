import axios from "axios";
import type {
  RecommendationDetail,
  RecommendationListResponse,
  UploadBatchDetail,
  UploadResponse,
  UploadStatsResponse,
} from "../types/api";

const client = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "",
});

export async function uploadWorkbook(file: File) {
  const formData = new FormData();
  formData.append("file", file);
  const { data } = await client.post<UploadResponse>("/api/uploads", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export async function getUploadStats() {
  const { data } = await client.get<UploadStatsResponse>("/api/uploads/stats/summary");
  return data;
}

export async function getBatchDetail(batchId: string | number) {
  const { data } = await client.get<UploadBatchDetail>(`/api/uploads/${batchId}`);
  return data;
}

export async function getRecommendations(params: Record<string, unknown>) {
  const { data } = await client.get<RecommendationListResponse>("/api/recommendations", { params });
  return data;
}

export async function getRecommendationDetail(recordId: string | number) {
  const { data } = await client.get<RecommendationDetail>(`/api/recommendations/${recordId}`);
  return data;
}

export function buildExportUrl(params: Record<string, string | number | undefined>) {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") {
      searchParams.set(key, String(value));
    }
  });
  return `/api/recommendations/export?${searchParams.toString()}`;
}
