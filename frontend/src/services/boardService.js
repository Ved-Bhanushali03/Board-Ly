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

export const joinBoardByCode = async (roomCode) => {
  const response = await axios.post(
    `${API_URL}/api/boards/join`,
    { roomCode },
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
