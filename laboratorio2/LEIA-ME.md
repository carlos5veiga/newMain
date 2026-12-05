# Laboratório 2.0

Protótipo independente para ouvir a execução de uma melodia e comparar afinação, entradas e duração sonora com o MusicXML. O laboratório original não precisa ser alterado nem publicado novamente. Esta pasta inclui suas próprias cópias da interface, bibliotecas, piano e 70 solfejos; preserve as licenças incluídas.

## Testar

Na raiz do projeto, execute `node laboratorio2/servidor.cjs 8002` e abra <http://127.0.0.1:8002/laboratorio2/>. Para publicar, envie **a pasta laboratorio2 inteira** para `/laboratorio2/` na hospedagem com HTTPS. Não basta abrir o HTML diretamente. O servidor local atende somente o próprio computador.

1. Escolha o solfejo e a voz em “Som e opções de reprodução”. Ouça a referência.
2. Ajuste o andamento e escolha o registro (partitura ou uma oitava acima/abaixo).
3. Em “Entrada de áudio”, clique em “Testar microfone / liberar dispositivos” e autorize o microfone. Encerre o teste, selecione o dispositivo e o canal e teste novamente. O automático escolhe o canal com maior sinal, inclusive em interfaces com o canal 1 vazio. O teste não guarda áudio e termina automaticamente após três minutos.
4. Sustente uma nota e confira o medidor em dBFS e a altura percebida. Se o sinal estiver baixo, aumente o ganho no app ou no dispositivo. Se estiver saturado, reduza o ganho físico ou digital. O ganho do app vai de −12 a +30 dB e não altera o ganho físico do equipamento. Ajuste o limiar de −72 a −30 dBFS: valores mais negativos reconhecem sons mais fracos e podem captar ruído. Os controles de ganho e limiar funcionam durante teste e gravação; a análise usa o último limiar escolhido ao encerrar.
5. Encerre o teste, clique em “Gravar e avaliar” e espere aparecer “Gravando”.
6. Cante ou toque sozinho, uma nota por vez, sem acompanhamento. Comece quando quiser, mantendo o pulso escolhido. Para notas repetidas, articule cada ataque.
7. Encerre depois da última nota. Ouça a gravação e examine o resumo, o diagnóstico da captura e a tabela. “Descartar” interrompe a captura ou análise. O limite é de três minutos; sair da página ou colocá-la em segundo plano descarta a captura.

## Como funciona e limites

O AudioWorklet captura PCM sem reproduzir o microfone nos alto-falantes. Um Worker analisa janelas de áudio com um detector baseado em YIN, estima alturas estáveis e segmenta os sons por silêncio, mudança de altura e variações de energia. A sequência é relacionada às notas da partitura permitindo omissões e sons extras. As ligaduras de prolongamento viram uma única duração. O primeiro som é alinhado à primeira nota; o silêncio inicial, incluindo pausas iniciais escritas, não é avaliado. Pausas entre notas afetam as entradas.

Afinação: até 50 cents de diferença. Ritmo: duração ±25% com mínimo de 120 ms e entrada ±25% da duração escrita com mínimo de 150 ms. Os percentuais consideram somente notas relacionadas; cobertura, ausências e extras são apresentados separadamente. São critérios experimentais de feedback, não uma nota pedagógica validada.

Adequado para voz solo ou instrumento tocando uma altura por vez, aproximadamente entre Dó2 e Fá6. Não avalia acordes, timbre, dinâmica, dicção ou interpretação. Reverberação, ruído, vibrato, ataques suaves e sons que decaem alteram a segmentação; repetições sem articulação podem ser percebidas como uma nota longa. A duração sonora pode diferir da duração musical intencional. Um erro de detecção ou de alinhamento pode influenciar o relatório. Não há compensação automática de mudança de andamento ou de oitava.

Todo o áudio e a análise permanecem na memória do navegador, sem upload, contas ou serviços de IA. O WAV para ouvir a tentativa é temporário. Não há cache offline/service worker nesta versão, para manter os experimentos independentes. A base de reprodução conserva seus idiomas; as instruções e os resultados novos estão inicialmente em português.

## Verificações

`node laboratorio2/verificar-avaliacao.cjs` testa sinais sintéticos, segmentação, diferenças de afinação e ritmo, omissões/extras, ligaduras, pausas, registro e recursos locais.

`node laboratorio2/verificar-captura.cjs` verifica o fluxo de captura com APIs simuladas: contexto seguro, permissão negada, finalização, análise, descarte e interrupções. Não substitui um teste com microfone real.

`node laboratorio2/verificar-canais.cjs` verifica o processador de captura com entradas mono e estéreo, canal 1 vazio, seleção de canais, oposição de fase e entrega do último bloco.

Referência da seleção de dispositivos: [MediaDevices.enumerateDevices](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/enumerateDevices). Os nomes e a lista de entradas dependem da permissão concedida ao navegador. “Atualizar dispositivos” renova a lista sem abrir o microfone; “Testar microfone” solicita a permissão quando necessário. O dispositivo ativo é mostrado durante a captura.

`node laboratorio2/verificar.cjs` e `node laboratorio2/verificar-audio.cjs` verificam a base de leitura/reprodução herdada.

A precisão com vozes, instrumentos e microfones reais ainda exige testes de campo. Compare as primeiras tentativas com a escuta de um professor antes de ajustar as tolerâncias.
