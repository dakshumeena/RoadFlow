import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { Route as RoadIcon } from "lucide-react";
import { login } from "../features/authSlice";
import { Form } from "../components/Common";
import api from "../api/axios";
import { endpoints as E } from "../api/endpoints";
export default function Login() {
  const dispatch = useDispatch(),
    navigate = useNavigate();
  return (
    <main className="grid min-h-dvh place-items-center px-5 py-10">
      <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-stone-200 bg-white">
        <div className="flex items-center gap-2.5 bg-stone-900 px-6 py-5 text-base font-semibold text-white sm:px-8">
          <span className="grid size-8 place-items-center rounded-lg bg-amber-300 text-stone-950">
            <RoadIcon size={19} aria-hidden="true" />
          </span>
          RoadFlow
        </div>
        <section className="p-6 sm:p-8">
          <h1 className="mb-5">Sign in</h1>
        <Form
          fullWidthSubmit
          singleColumn
          fields={[
            { name: "email", type: "email", autoComplete: "username" },
            { name: "password", type: "password", autoComplete: "current-password" },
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
        </section>
      </div>
    </main>
  );
}
