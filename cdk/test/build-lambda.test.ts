import * as fs from 'fs';
import * as path from 'path';

const script = fs.readFileSync(path.join(__dirname, '..', 'build-lambda.sh'), 'utf8');
const lines = script.split('\n');

describe('build-lambda.sh が作る run.sh', () => {
  test('認可API の gunicorn は --timeout 0（Lambda の凍結・解凍でワーカーを心拍切れで殺さない）', () => {
    const line = lines.find((l) => l.includes('authorization)') && l.includes('gunicorn'));
    expect(line).toBeDefined();
    expect(line).toMatch(/--timeout 0\s/);
  });

  test('gunicorn を使うのは認可API だけ（MCP は uvicorn で、同じ心拍の仕組みはない）', () => {
    expect(lines.filter((l) => l.includes('gunicorn --bind'))).toHaveLength(1);
  });

  test('MCP はまとめた MCP（hub）だけ。アプリごとの MCP（mcp・words・vision の入口）は作らない', () => {
    expect(script).toMatch(/for app in authorization app_api words vision hub; do/);
    expect(lines.filter((l) => l.includes("server='uvicorn"))).toEqual([
      "    hub) server='uvicorn hub_main:app --host 0.0.0.0 --port 8080' ;;",
    ]);
    expect(script).not.toContain('mcp_main');
  });

  test('共有のコネクタの部品（mcp_connector）は、まとめた MCP にだけ載せる', () => {
    expect(script).toContain('    hub) cp -R "$services/mcp_connector/mcp_connector" "$out/" ;;');
  });

  test('まとめた MCP は uvicorn で hub_main:app を動かし、3つのアプリのパッケージだけを載せる（ほかの入口の .py は載せない）', () => {
    expect(script).toContain("hub) server='uvicorn hub_main:app");
    const hub = script.slice(script.indexOf('    hub)\n      cp -R'));
    const line = hub.slice(0, hub.indexOf(';;'));
    for (const pkg of ['sync/sync', 'meals/meals', 'training/training', 'reports/reports', 'composition/composition',
      'mcp/connector', 'words/words', 'vision/vision']) {
      expect(line).toContain(`"$services/${pkg}"`);
    }
    expect(line).not.toMatch(/\.py/);
  });

  test('ことばとなりたい自分には同期の部品だけを載せる（KARADA のコンテキストは載せない）', () => {
    expect(script).toContain('words | vision)\n      cp -R "$services/sync/sync" "$out/" ;;');
  });
});
