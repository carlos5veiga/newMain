# Laboratório 1.5 — afinador vocal

Página independente em `laboratorio15/` para investigar a captura do microfone e a detecção de altura em tempo real. Não depende de bibliotecas, serviços externos nem dos arquivos dos outros laboratórios.

## Abrir localmente

Na raiz do repositório:

```text
node laboratorio15/servidor.cjs 8015
```

Abra <http://127.0.0.1:8015/laboratorio15/>. Não abra o HTML diretamente pelo explorador de arquivos. O servidor aceita somente conexões locais; Ctrl+C o encerra. O link de retorno para Ferramentas se destina ao site completo, não ao servidor isolado de teste.

## Testar com seu microfone

1. Clique em **Iniciar microfone** e autorize o acesso no navegador. Os nomes dos dispositivos ficam disponíveis após a autorização.
2. Para trocar de dispositivo, clique em **Parar**, selecione a entrada e inicie novamente. **Atualizar dispositivos** renova a lista sem solicitar captura. A página também acompanha mudanças na lista de dispositivos.
3. Selecione o canal correto da interface. O modo automático usa o canal com maior energia, com uma margem para evitar trocas desnecessárias. Os canais não são somados, evitando cancelamento de fase. É possível trocar de canal durante a captura. A página informa o canal efetivamente usado.
4. Sustente uma vogal sem acompanhamento. Confira o nome da nota, a frequência em Hz e o desvio em cents. O padrão é Lá4 = 440 Hz, em temperamento igual. Dó central é Dó4.
5. Verde corresponde a até ±10 cents; a cor passa gradualmente por âmbar até vermelho em ±50 cents. O ponteiro à esquerda indica subtonação, e à direita, sobretonação. Isso compara a voz com a **nota mais próxima**, não com uma nota pretendida ou uma partitura. Ao cruzar meio semitom, o nome muda para a nota vizinha.
6. O gráfico apresenta a altura dos últimos 12 segundos. As linhas representam semitons; as faixas claras, ±10 cents. Trechos sem altura reconhecida interrompem o traçado.
7. Se houver sinal fraco, aproxime-se do microfone, aumente o ganho digital ou abaixe o limiar. Valores mais negativos de limiar aceitam sons mais fracos e também ruído. O ganho digital não altera o ganho físico do equipamento. Saturação pede redução do ganho digital ou físico.
8. **Parar**, sair da página ou colocá-la em segundo plano encerra a captura e libera os recursos. O gráfico fica congelado para consulta; iniciar novamente limpa o histórico. Se o navegador interromper o áudio ou o dispositivo desconectar, a página informa a interrupção e permite reiniciar.

Não há gravação, reprodução do microfone, envio de áudio, telemetria ou armazenamento persistente. Só as janelas atuais de áudio e um histórico curto de alturas ficam em memória.

## Publicar

Envie estes seis arquivos, preservando os nomes, para `/laboratorio15/` na hospedagem com **HTTPS**:

- `index.html`
- `style.css`
- `app.js`
- `pitch-core.js`
- `pitch-worker.js`
- `capture-worklet.js`

O servidor `.cjs`, os verificadores e este documento são ferramentas locais e não precisam ser publicados. Não há service worker ou cache offline nesta versão. O servidor deve entregar os arquivos JavaScript com um tipo MIME apropriado. A página não solicita o microfone ao abrir: a captura depende do botão Iniciar.

## Arquitetura e limites

O AudioWorklet captura uma janela de pelo menos 80 ms, atualizada aproximadamente a cada 35 ms. A saída é silenciosa. Um Worker separado executa um detector monofônico baseado em YIN: busca inicial com redução da taxa de amostragem por médias, refinamento do período na taxa original e mediana móvel de até três estimativas para estabilizar a leitura. O limiar de energia evita interpretar silêncio como altura.

A comunicação mantém no máximo um quadro em análise e um quadro mais recente aguardando; quadros intermediários são descartados quando necessário para não acumular atraso. A análise não bloqueia o desenho da interface. O tempo real tem a latência do dispositivo, do navegador e das janelas de análise; não significa resposta instantânea.

Faixa aproximada: 65 a 1500 Hz, abrangendo Dó2 a Fá6. Desenvolvido para voz solo ou um instrumento com uma nota por vez. Ruído, reverberação, vibrato, harmônicos muito fortes, saturação e processamento imposto pelo dispositivo podem afetar a leitura. O ganho digital aumenta o nível de detecção, mas não recupera informação perdida na entrada. A média usada na redução de taxa é um filtro simples e não elimina toda interferência de altas frequências.

Esta versão isola captura e altura; não resolve por si só alinhamento com partitura, ritmo ou segmentação de notas do Laboratório 2.0. Os arquivos de 2.0 não foram alterados. Compare esta leitura ao cantar notas sustentadas antes de migrar mudanças para a avaliação de melodias.

Referências das APIs: [Media Capture and Streams — W3C](https://www.w3.org/TR/mediacapture-streams/) e [Web Audio API — W3C](https://www.w3.org/TR/webaudio-1.1/).

## Verificações

```text
node laboratorio15/verificar.cjs
node laboratorio15/verificar-captura.cjs
```

O primeiro verificador testa 312 sinais sintéticos a 44,1/48/96 kHz, com desafinação e harmônicos; silêncio, ruído, DC, ganho e saturação; o código real do Worklet e do Worker; e os recursos locais. Nos casos sintéticos incluídos, o maior erro medido foi de aproximadamente 0,18 cent. Isso não representa precisão garantida com voz real.

O segundo testa o fluxo da interface com APIs simuladas: contexto seguro, permissão negada, cancelamento pendente, falhas, seleção de dispositivo/canal, fila limitada, ajuste de ganho/limiar, indicação da nota e do ponteiro, silêncio e encerramento da captura.

A entrega HTTP dos seis arquivos foi verificada no servidor local. A inspeção visual automatizada não foi concluída. Ainda é necessário testar a aparência em celular/computador e o funcionamento com voz, microfones e interfaces reais.
