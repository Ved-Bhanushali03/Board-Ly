import axios from "axios";

const API_URL = "http://localhost:9090";

const getAuthHeaders = () => {
  const token = localStorage.getItem("boardly_token");
  return {
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  };
};

export const fetchUserBoards = async () => {
  const response = await axios.get(`${API_URL}/api/boards`, getAuthHeaders());
  return response.data;
};

export const createNewBoard = async (boardData) => {
  const response = await axios.post(`${API_URL}/api/boards`, boardData, getAuthHeaders());
  return response.data;
};

export const fetchBoardDetails = async (id) => {
  const response = await axios.get(`${API_URL}/api/boards/${id}`, getAuthHeaders());
  return response.data;
};

export const extractRoomCodeOrId = (input) => {
  if (!input || typeof input !== "string") return "";
  let cleaned = input.trim();

  // Check if it has /board/ in it (e.g. http://localhost:5173/board/4F9A2C, /board/67a32b, etc.)
  const boardMatch = cleaned.match(/\/board\/([a-zA-Z0-9_-]+)/i);
  if (boardMatch && boardMatch[1]) {
    return boardMatch[1].trim();
  }

  // Check if it's a full URL
  if (cleaned.includes("://") || cleaned.startsWith("//")) {
    try {
      const url = new URL(cleaned.startsWith("//") ? `http:${cleaned}` : cleaned);
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length > 0) {
        return parts[parts.length - 1].trim();
      }
    } catch (e) {
      // fallback if invalid URL structure
    }
  }

  // If it has slashes, take the last segment
  if (cleaned.includes("/")) {
    const parts = cleaned.split("/").filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1].trim();
    }
  }

  return cleaned;
};

export const joinBoardByCode = async (rawCodeOrLink) => {
  const codeOrId = extractRoomCodeOrId(rawCodeOrLink);
  const response = await axios.post(
    `${API_URL}/api/boards/join`,
    { roomCode: codeOrId || rawCodeOrLink },
    getAuthHeaders()
  );
  return response.data;
};

export const saveBoardCanvas = async (id, data) => {
  const response = await axios.put(`${API_URL}/api/boards/${id}`, data, getAuthHeaders());
  return response.data;
};

export const removeBoard = async (id) => {
  const response = await axios.delete(`${API_URL}/api/boards/${id}`, getAuthHeaders());
  return response.data;
};
