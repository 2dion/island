declare const __HASHES__: Record<string, string>;
/** public/에 둔 파일의 주소. 내용이 바뀌면 주소도 바뀌어, 브라우저에 남은 옛 파일과 섞이지 않는다. */
export const asset = (url: string) => { const v = __HASHES__[url.replace('./', '')]; return v ? `${url}?v=${v}` : url; };
