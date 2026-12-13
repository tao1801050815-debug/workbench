import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const serverProc = spawn(npmCmd, ['run', 'dev:server'], { stdio: 'inherit', shell: isWin });
const webProc = spawn(npmCmd, ['run', 'dev:web'], { stdio: 'inherit', shell: isWin });

function shutdown() {
  serverProc.kill();
  webProc.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
