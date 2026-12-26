export const send = (res, code, body, type = 'application/json', headers = {}) => {
  res.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', ...headers });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};
