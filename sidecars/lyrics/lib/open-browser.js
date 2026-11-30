import { spawn } from 'node:child_process';

/**
 * Open an https:// URL in the user's default browser without shell interpolation.
 * @param {string} targetUrl
 * @returns {Promise<void>}
 */
export function openInBrowser(targetUrl) {
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return Promise.reject(new Error('Invalid URL'));
  }

  if (parsed.protocol !== 'https:') {
    return Promise.reject(new Error('Only https:// URLs are allowed'));
  }

  const safeUrl = parsed.toString();

  return new Promise((resolve, reject) => {
    let command;
    let args;

    if (process.platform === 'win32') {
      command = 'rundll32.exe';
      args = ['url.dll,FileProtocolHandler', safeUrl];
    } else if (process.platform === 'darwin') {
      command = 'open';
      args = [safeUrl];
    } else {
      command = 'xdg-open';
      args = [safeUrl];
    }

    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.on('error', reject);
    child.unref();
    resolve();
  });
}
