# Roteiro de teste em aparelhos reais

Os testes automáticos usam os motores do Chrome, Firefox e Safari, mas não a câmera de um aparelho
de verdade. Este roteiro cobre essa parte. Leva uns 15 minutos por aparelho.

**Antes de começar**

- Use um paciente fictício. A pessoa filmada pode ser da própria equipe.
- O endereço precisa ser **HTTPS com certificado aceito pelo aparelho**. Sem isso o navegador não
  libera a câmera. É o primeiro item a conferir na rede da clínica.
- Anote aparelho, versão do sistema e navegador.

**Aparelhos:** iPhone (Safari), iPad (Safari), Android (Chrome), Windows (Chrome) e Windows (Firefox).

| # | O que fazer | O que deve acontecer |
|---|---|---|
| 1 | Abrir o endereço e entrar | Sem aviso de certificado. Tela inteira, sem rolar para o lado |
| 2 | Tocar nos campos do cadastro | A tela não dá zoom sozinha. O teclado não cobre o campo |
| 3 | Cadastrar o paciente e tentar trocar de tela no meio | O sistema avisa e não perde o texto |
| 4 | Nova avaliação por foto, "Abrir câmera" | O navegador pede permissão uma vez. A imagem aparece |
| 5 | Ficar de corpo inteiro na frente da câmera | O esqueleto acompanha o corpo, sem travar |
| 6 | Virar o aparelho com a câmera aberta | Imagem e esqueleto continuam alinhados |
| 7 | "Capturar imagem", conferir e analisar | As medidas aparecem em até alguns segundos |
| 8 | Repetir com "Enviar foto", usando uma foto da galeria | A foto fica em pé, não deitada |
| 9 | Avaliação por vídeo: gravar 10 segundos | O contador anda e o vídeo pode ser revisto |
| 10 | Processar o vídeo | "Na fila", depois o progresso, depois o resultado |
| 11 | Enviar um vídeo da galeria (no iPhone, também em "Alta eficiência") | Processa, ou explica o motivo |
| 12 | ROM: gravar um movimento com a prévia | O ângulo muda durante o movimento |
| 13 | Baixar o PDF | Abre com nome, imagens e medidas |
| 14 | Bloquear a tela durante a gravação e voltar | O sistema avisa. Não fica preso em "Gravando" |
| 15 | Recusar a permissão da câmera | Explica e deixa enviar arquivo |
| 16 | Tema escuro e, no iPhone, letra maior nos ajustes | Tudo continua legível |
| 17 | Sair | Volta ao login. O botão voltar não mostra dados |

**Se algo falhar:** número do item, aparelho, versão, horário e uma foto da tela **sem dados de
paciente real**.

## Resultados

| Data | Aparelho e versão | Navegador | Itens com falha | Observação |
|---|---|---|---|---|
| | | | | |
