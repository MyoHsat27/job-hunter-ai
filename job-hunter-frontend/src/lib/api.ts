import axios from "axios";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3100/api";

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("access_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && typeof window !== "undefined") {
      localStorage.removeItem("access_token");
      window.dispatchEvent(new CustomEvent("auth:unauthorized"));
    }
    return Promise.reject(error);
  },
);

// --- Types ---

export interface SearchHit {
  id: string;
  title: string;
  company: string;
  description: string;
  location?: string;
  source: "LINKEDIN" | "INDEED" | "JOBSDB";
  url: string;
  postedAt: string;
  createdAt: string;
  _score: number | null;
}

export interface SearchResponse {
  hits: SearchHit[];
  total: number;
  nextPageToken: string | null;
}

export interface ChatSession {
  id: string;
  userId: string;
  title?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: "user" | "assistant" | "system";
  content: string;
  metadata?: {
    citedJobs?: {
      jobId: string;
      title: string;
      company: string;
      url: string;
    }[];
    intent?: string;
    retrievedJobCount?: number;
  };
  createdAt: string;
}

export interface UserExperience {
  id?: string;
  position: string;
  company: string;
  startDate?: string | null;
  endDate?: string | null;
  description?: string | null;
}

export interface UserProfile {
  id: string;
  userId: string;
  name?: string;
  description?: string;
  positionTitle?: string;
  experiences?: UserExperience[];
}

export interface UserMe {
  id: string;
  email: string;
  createdAt: string;
  updatedAt: string;
  profile?: UserProfile;
}

// --- API Functions ---

export const authApi = {
  login: (data: { email: string; password: string }) =>
    api.post<{ access_token: string }>("/auth/login", data),
  register: (data: { email: string; password: string }) =>
    api.post("/auth/register", data),
};

export const searchApi = {
  search: (params: {
    q?: string;
    location?: string;
    pageSize?: number;
    page?: number;
  }) => {
    const { page, ...rest } = params;
    const pageSize = rest.pageSize ?? 20;
    const queryParams: Record<string, string | number | undefined> = { ...rest, pageSize };

    if (page && page > 1) {
      const cursor = { q: rest.q, location: rest.location, offset: (page - 1) * pageSize, pageSize };
      queryParams.searchAfter = btoa(JSON.stringify(cursor));
    }

    return api.get<SearchResponse>("/search", { params: queryParams });
  },
};

export const chatApi = {
  createSession: (data?: { title?: string }) =>
    api.post<ChatSession>("/chat/sessions", data),
  getSessions: () => api.get<ChatSession[]>("/chat/sessions"),
  getMessages: (
    sessionId: string,
    params?: { limit?: number; offset?: number },
  ) =>
    api.get<ChatMessage[]>(`/chat/sessions/${sessionId}/messages`, { params }),
  deleteSession: (sessionId: string) =>
    api.delete(`/chat/sessions/${sessionId}`),
  // SSE endpoint — uses native fetch for streaming
  sendMessage: (sessionId: string, content: string) => {
    const token =
      typeof window !== "undefined"
        ? localStorage.getItem("access_token")
        : null;
    return fetch(`${API_BASE_URL}/chat/sessions/${sessionId}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ content }),
    });
  },
};

export const cvApi = {
  upload: (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return api.post("/cv/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
};

export const usersApi = {
  getMe: () => api.get<UserMe>("/users/me"),
  updateProfile: (data: {
    name?: string;
    description?: string;
    positionTitle?: string;
    experiences?: Omit<UserExperience, "id">[];
  }) => api.patch<UserProfile>("/users/me/profile", data),
};
