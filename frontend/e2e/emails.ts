import { expect, type APIRequestContext } from "@playwright/test";

const MAIL = process.env.E2E_MAIL_URL ?? "";

/** Espera o e-mail com este assunto e devolve o link de uso único dele. */
async function emailLink(
  api: APIRequestContext,
  email: string,
  subject: string,
) {
  const query = new URLSearchParams({
    query: `to:"${email}" subject:"${subject}"`,
  });
  let id = "";
  await expect
    .poll(
      async () => {
        const found = await api.get(`${MAIL}/api/v1/search?${query}`);
        // A mais nova vem primeiro.
        id = (await found.json()).messages[0]?.ID ?? "";
        return id;
      },
      { message: `e-mail para ${email}`, timeout: 20000 },
    )
    .not.toBe("");
  const message = await (await api.get(`${MAIL}/api/v1/message/${id}`)).json();
  return /https?:\S+#\S+/.exec(message.Text)![0];
}

export const inviteLink = (api: APIRequestContext, email: string) =>
  emailLink(api, email, "Convite");
export const resetLink = (
  api: APIRequestContext,
  email: string,
  subject = "senha nova",
) => emailLink(api, email, subject);

/** Cria a senha pelo link, como a pessoa convidada. */
export async function acceptInvite(
  api: APIRequestContext,
  email: string,
  password: string,
) {
  const token = (await inviteLink(api, email)).split("#")[1];
  const reply = await api.post("/api/auth/activate", {
    headers: {
      "X-Requested-With": "Biometria",
      Origin: process.env.E2E_BASE_URL!,
    },
    data: { token, name: "Pessoa Fictícia", password },
  });
  expect(reply.status(), await reply.text()).toBe(200);
}
