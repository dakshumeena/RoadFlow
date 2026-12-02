import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { login } from "../features/authSlice";
import { Form } from "../components/Common";
import api from "../api/axios";
import { endpoints as E } from "../api/endpoints";
export default function Login() {
  const dispatch = useDispatch(),
    navigate = useNavigate();
  return (
    <main className="min-h-screen grid place-items-center p-5">
      <div className="panel w-full max-w-md">
        <h1>RoadFlow</h1>
        <p className="mb-6 text-slate-500">
          Sign in to your construction workspace
        </p>
        <Form
          fields={[
            { name: "email", type: "email" },
            { name: "password", type: "password" },
          ]}
          label="Sign in"
          onSubmit={async (v) => {
            const { data } = await api.post(E.login, v);
            if (!data.token || !data.user)
              throw Error("Unexpected login response");
            localStorage.setItem("token", data.token);
            localStorage.setItem("user", JSON.stringify(data.user));
            dispatch(login(data));
            navigate("/");
          }}
        />
      </div>
    </main>
  );
}
