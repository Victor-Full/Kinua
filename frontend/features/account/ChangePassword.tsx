"use client";
import { useState } from "react";
import { kinua } from "@/engines/api/endpoints";
import { formText } from "@/engines/domain/form";
import { useApiMutation } from "@/shared/hooks/useApiMutation";
import { Button } from "@/shared/ui/Button";
import { ErrorMessage, SuccessMessage } from "@/shared/ui/feedback";
import { TextField } from "@/shared/ui/Field";
import NewPasswordField from "@/shared/ui/NewPasswordField";

export default function ChangePassword() {
  const [message, setMessage] = useState("");
  const change = useApiMutation(kinua.changePassword);
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setMessage("");
    void change.run(
      {
        current_password: formText(data, "current_password"),
        password: formText(data, "password"),
      },
      () => {
        form.reset();
        setMessage(
          "Senha trocada. Os outros aparelhos conectados foram encerrados.",
        );
      },
    );
  }
  return (
    <section className="panel">
      <h2>Trocar senha</h2>
      <form onSubmit={submit}>
        <TextField
          label="Senha atual"
          name="current_password"
          type="password"
          autoComplete="current-password"
          required
        />
        <NewPasswordField />
        <ErrorMessage message={change.error} />
        <SuccessMessage message={message} />
        <Button type="submit" disabled={change.busy}>
          {change.busy ? "Trocando…" : "Trocar senha"}
        </Button>
      </form>
    </section>
  );
}
