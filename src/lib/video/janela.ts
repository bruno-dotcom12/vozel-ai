// A moldura da janela do B-roll no quadro de 1080x1920 (módulo sem Node: layout-rosto.ts, que a prévia do site alcança, precisa dela; o render e os elementos também).
/** O HyperFrames desenha ali e o ffmpeg recorta e põe no mesmo lugar. */
export const JANELA_BROLL = { x: 108, y: 300, largura: 864, altura: 1000 } as const;
