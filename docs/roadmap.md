# Próximas etapas

Atualizado em 28/12/2026. Alvo: pronto para as clínicas no fim de janeiro de 2027.
A situação de cada parte está em [`estado-atual.md`](estado-atual.md).

## Até a entrega

1. **Backend, segurança**, em 7 etapas (andamento no [`CONTEXTO.md`](frontend/CONTEXTO.md)): e-mail, convite, senha, segundo fator
   para todos, sessão e formato das respostas, prontos. A chave de acesso fica para depois do piloto.
2. **Operação**, em 5 etapas: registros de erro, saúde do processador, vigia com avisos, backup com restauração de teste e
   atualização em um comando com [guia para cada aviso](avisos.md). Pronta no código; falta ligar no servidor.
3. **Backup:** banco e arquivos em outro local, metas de perda e de tempo de volta. O teste de restauração já é mensal e automático.
4. **Servidor e homologação:** escolher o servidor, tornar o repositório privado, publicar com HTTPS e repetir lá o teste de carga.
5. **Validação final:** [roteiro em aparelhos reais](frontend/ROTEIRO-APARELHOS.md), teste de invasão externo e clínica piloto.
6. **Visual e manual guiado:** trabalho do UI/UX, em paralelo.

## Depende de outras pessoas

- Prazo de guarda e exclusão do prontuário, bases legais e contratos da LGPD: jurídico.
- Enquadramento regulatório: consultoria especializada.
- Erro aceitável de cada medida: responsável clínico, com o [protocolo de validação](clinical-validation-protocol.md).

## Depois da entrega

- Modelos de laudo por clínica e assinatura verificável.
- Gráficos de evolução por medida.
- Cobrança automática e clínicas com várias unidades.
- Login único para clientes grandes.
- Portal do paciente, depois de definir consentimento e escopo.
- Comparação das medidas com instrumento de referência.

Nenhum módulo novo entra antes de segurança, operação e validação das medidas atuais.
