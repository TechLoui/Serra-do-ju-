import { localISO } from "./domain.mjs";

const form = document.querySelector("#birthday-form");
const message = document.querySelector("#birthday-message");
const token = location.hash.slice(1);
if (!/^[\w-]{43}$/.test(token)) {
  message.textContent = "Abra o link individual enviado pela pousada.";
} else {
  form.hidden = false;
  form.elements.birthDate.max = localISO();
}

form.onsubmit = async (event) => {
  event.preventDefault();
  const button = form.querySelector("button");
  button.disabled = true;
  message.textContent = "";
  try {
    const response = await fetch("/api/customer-birthday", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, birthDate: form.elements.birthDate.value }),
    });
    const data = await response.json();
    if (response.ok && data.saved) {
      form.reset();
      form.hidden = true;
      history.replaceState(null, "", location.pathname);
      message.textContent = "Pronto, a pousada recebeu sua data de nascimento.";
    } else if (response.status === 410) {
      form.hidden = true;
      message.textContent = "Este link já foi usado ou expirou. Peça um novo link à pousada.";
    } else if (data.error === "CUSTOMER_BIRTH_DATE_INVALID") {
      message.textContent = "Confira a data de nascimento e tente novamente.";
    } else {
      message.textContent = "Não foi possível salvar agora. Tente novamente em instantes.";
    }
  } catch {
    message.textContent = "Não foi possível salvar agora. Tente novamente em instantes.";
  } finally { button.disabled = false; }
};
