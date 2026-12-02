import { createSlice } from "@reduxjs/toolkit";
let user = null;
try {
  user = JSON.parse(localStorage.getItem("user"));
} catch {}
const slice = createSlice({
  name: "auth",
  initialState: { user, token: localStorage.getItem("token") },
  reducers: {
    login: (s, a) => {
      s.user = a.payload.user;
      s.token = a.payload.token;
    },
    logout: (s) => {
      s.user = null;
      s.token = null;
    },
  },
});
export const { login, logout } = slice.actions;
export default slice.reducer;
