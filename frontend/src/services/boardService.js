import axios from "axios";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:9090";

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

export const joinBoardByInvite = async (inviteInput) => {
  let inviteToken = inviteInput.trim();
  try {
    const inviteUrl = new URL(inviteToken);
    inviteToken = inviteUrl.hash.slice(1)
      || inviteUrl.pathname.split("/").filter(Boolean).pop()
      || "";
  } catch {
    // The input can be either the raw token or the full invite URL.
  }
  const response = await axios.post(
    `${API_URL}/api/boards/join`,
    { inviteToken },
    getAuthHeaders()
  );
  return response.data;
};

export const createBoardInvite = async (id, role, expiresInDays) => {
  const response = await axios.post(
    `${API_URL}/api/boards/${id}/invites`,
    { role, expiresInDays },
    getAuthHeaders()
  );
  return response.data;
};

export const fetchBoardInvites = async (id) => {
  const response = await axios.get(`${API_URL}/api/boards/${id}/invites`, getAuthHeaders());
  return response.data;
};

export const revokeBoardInvite = async (id, inviteId) => {
  const response = await axios.post(
    `${API_URL}/api/boards/${id}/invites/${inviteId}/revoke`,
    {},
    getAuthHeaders()
  );
  return response.data;
};

export const deleteBoardInvite = async (id, inviteId) => {
  const response = await axios.delete(`${API_URL}/api/boards/${id}/invites/${inviteId}`, getAuthHeaders());
  return response.data;
};

export const updateBoardMemberRole = async (id, userId, role) => {
  const response = await axios.patch(
    `${API_URL}/api/boards/${id}/members/${userId}`,
    { role },
    getAuthHeaders()
  );
  return response.data;
};

export const removeBoardMember = async (id, userId) => {
  const response = await axios.delete(`${API_URL}/api/boards/${id}/members/${userId}`, getAuthHeaders());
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
