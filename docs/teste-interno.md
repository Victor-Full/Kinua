# Teste interno no Windows

Para instalar o KINUA no seu computador e testar como uma clínica usaria. A instalação leva cerca de uma hora, quase toda de espera, e o
teste, de duas a três horas.

**Use só pacientes inventados.** A pessoa filmada pode ser da própria equipe. Tudo fica no seu computador, e os e-mails do sistema caem em uma
caixa de teste, também nele.

## 1. Preparar o computador

- Windows 11 ou Windows 10 (22H2), 8 GB de memória ou mais, 20 GB livres, webcam e Chrome.
- Um aplicativo de códigos no celular, como Google Authenticator ou Microsoft Authenticator.

Abra o **PowerShell** pelo menu Iniciar e rode:

```powershell
winget install -e --id Git.Git
winget install -e --id Docker.DockerDesktop
```

Reinicie o computador, abra o **Docker Desktop**, aceite os termos e espere ele dizer que está rodando. Não é preciso criar conta. Se ele
reclamar de WSL, rode `wsl --install` em um PowerShell aberto como administrador e reinicie. Se reclamar de virtualização, ela precisa ser
ligada na BIOS do computador.

## 2. Instalar

Em um PowerShell novo, um bloco por vez:

```powershell
cd $HOME
git clone https://github.com/Victor-Full/Kinua.git kinua
cd kinua
```

Crie a configuração, já com uma senha própria para o banco. Rode **só uma vez**:

```powershell
(Get-Content .env.example) -replace 'replace-with-a-long-random-password', [guid]::NewGuid().ToString('N') | Set-Content .env
```

Monte e ligue o sistema. A primeira vez demora, porque baixa tudo:

```powershell
docker compose up -d --build
docker compose exec backend python -m alembic upgrade head
```

Crie a conta que administra a plataforma. Ele pede uma senha de 12 caracteres ou mais, que não aparece enquanto você digita:

```powershell
docker compose exec backend python -m app.seed --platform-admin --email plataforma@teste.local
```

## 3. Primeiro acesso

| Endereço | O que é |
|---|---|
| http://localhost:3000 | O KINUA |
| http://localhost:8025 | A caixa de teste, onde chegam os convites e os links de senha |

1. Entre no KINUA com `plataforma@teste.local`. Toque em **Já tenho o aplicativo**, leia o QR code, digite o código e guarde os códigos de reserva.
2. Em **Clínicas**, preencha o nome em "Nova clínica" e toque em **Salvar clínica**. Crie duas: `Clínica Teste A` e `Clínica Teste B`.
3. Em **Usuários e acessos**, convide um **Administrador da clínica** para cada uma, com e-mails inventados e diferentes, como `dono-a@teste.local`.
4. Saia. Na caixa de teste, abra o convite, siga o link e crie a senha.
5. Entre com a conta nova e ligue a verificação dela no aplicativo. Cada conta tem o próprio código.

A conta da plataforma só administra acessos. Os pacientes e as avaliações ficam nas contas das clínicas.

## 4. Roteiro

Faça uma vez como administrador da clínica e outra como fisioterapeuta.

| # | O que fazer | O que deve acontecer |
|---|---|---|
| 1 | Entrar, sair e pedir uma senha nova | O acesso funciona, e o link chega na caixa de teste |
| 2 | Na clínica, convidar um fisioterapeuta e aceitar o convite | A pessoa cria a senha e vê só a própria clínica |
| 3 | Cadastrar, editar, buscar e arquivar um paciente | Nada se perde, e o arquivado pode voltar |
| 4 | Sair no meio de um cadastro | O sistema avisa antes de descartar o texto |
| 5 | Avaliar por foto, com a câmera e com um arquivo | As medidas aparecem e podem ser confirmadas ou descartadas |
| 6 | Gravar um vídeo de 10 segundos e processar | O vídeo passa pela fila e chega ao resultado |
| 7 | Medir a flexão do joelho dentro de um protocolo | O resultado chega à revisão e ao laudo |
| 8 | Enviar um arquivo errado ou um vídeo com mais de 60 segundos | A tela explica o motivo e como tentar de novo |
| 9 | Concluir a avaliação e baixar o PDF | Nome, imagens e medidas são do paciente certo |
| 10 | Fazer uma segunda avaliação e comparar | A evolução aparece, e o primeiro laudo não muda |
| 11 | Cadastrar um paciente de mesmo nome nas duas clínicas | Os dados não se misturam |
| 12 | Pedir a alguém que nunca viu o sistema para avaliar um paciente | A pessoa termina sem ajuda |

A câmera do celular fica para depois: ela exige um servidor com HTTPS. O roteiro dela está em [`frontend/ROTEIRO-APARELHOS.md`](frontend/ROTEIRO-APARELHOS.md).

### Anotar um problema

Número do item, horário, o que você fez, o que esperava e o que apareceu, com uma imagem da tela. Se a tela mostrar um código, como
`K7F3-92QA`, anote também: ele leva direto ao erro.

| Gravidade | Exemplo | O que fazer |
|---|---|---|
| Grave | Dado de outro paciente, texto perdido, laudo errado, acesso indevido | Pare o teste e avise na hora |
| Média | Uma tarefa não termina, mas há outro caminho | Anote e siga |
| Leve | Texto confuso, alinhamento, sugestão | Anote e siga |

Para mandar junto os registros do sistema, que não têm dado de paciente:

```powershell
docker compose logs --since 24h backend worker > registros.txt
```

## 5. No dia a dia

Rode sempre dentro da pasta: `cd $HOME\kinua`.

| Para | Comando |
|---|---|
| Ligar | Abra o Docker Desktop e rode `docker compose up -d` |
| Desligar | `docker compose stop` |
| Ver se está tudo no ar | `docker compose ps -a` |

Para receber uma versão nova, sem perder o que já cadastrou:

```powershell
git pull
docker compose up -d --build
docker compose exec backend python -m alembic upgrade head
```

**Não use `docker compose down -v`: apaga o banco e os arquivos.**

## 6. Se algo não funcionar

| O que aparece | O que fazer |
|---|---|
| `winget`, `git` ou `docker` não é reconhecido | Feche o PowerShell e abra outro. Se continuar, reinicie o computador |
| Não conecta ao Docker | Abra o Docker Desktop e espere ele dizer que está rodando |
| A porta 3000 ou 8025 já está em uso | Feche o outro programa que usa a porta e rode `docker compose up -d` |
| A página não abre | Espere um minuto e rode `docker compose ps -a`. Se algo não estiver no ar: `docker compose logs --tail 80` |
| O convite não chegou | Espere um minuto e atualize a caixa de teste. Se não vier: `docker compose restart worker` |
| Código do aplicativo recusado | Acerte a hora do celular e do computador para automática e use o código seguinte |
| A câmera não abre | Use `http://localhost:3000`, no próprio computador, e permita a câmera no navegador |
