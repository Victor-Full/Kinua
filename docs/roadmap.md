# Próximas etapas

Atualizado em 22/12/2026. Alvo: pronto para as clínicas no fim de janeiro de 2027.
A situação de cada parte está em [`estado-atual.md`](estado-atual.md).

## Até a entrega

1. **Banco de dados:** aplicar o plano depois de aprovado, em partes pequenas e testadas.
2. **Backend, segurança:**
   - segundo fator para administradores;
   - recuperação de senha com link de uso único;
   - sessão renovada com o uso e aviso antes de encerrar;
   - recusa de entrada inválida sem erro 500;
   - formato das respostas declarado nas rotas.
3. **Operação:** registro de erros do backend e do processador de vídeos, monitoramento, alertas e roteiro de incidentes.
4. **Backup:** banco e arquivos em outro local, metas de perda e de tempo de volta, teste de restauração periódico.
5. **Servidor e homologação:** escolher o servidor, tornar o repositório privado, publicar com HTTPS e repetir lá o teste de carga.
6. **Validação final:** [roteiro em aparelhos reais](frontend/ROTEIRO-APARELHOS.md), teste de invasão externo e clínica piloto.
7. **Visual e manual guiado:** trabalho do UI/UX, em paralelo.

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
