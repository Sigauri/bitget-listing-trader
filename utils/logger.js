
import chalk from 'chalk';
import fs from 'fs';
import path from 'path';

const LOG_PATH = path.join(process.cwd(), 'app.log');

function writeToFile(line) {
  fs.appendFile(LOG_PATH, line + '\n', err => {
    if (err) console.error('Failed to write log file:', err);
  });
}

function makeLine(level, args) {
  const ts = new Date().toISOString();
  const msg = args.map(a => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
  return `[${ts}] ${level} ${msg}`.trim();
}

export function log(...args) {
  const base = makeLine('', args);
  writeToFile(base);
  console.log(chalk.gray(`[${new Date().toISOString()}]`), ...args);
}

export const logger = {
  info: (...args) => {
    const line = makeLine('INFO', args);
    writeToFile(line);
    console.log(
      chalk.gray(`[${new Date().toISOString()}]`),
      chalk.cyan('INFO'),
      ...args
    );
  },
  success: (...args) => {
    const line = makeLine('SUCCESS', args);
    writeToFile(line);
    console.log(
      chalk.gray(`[${new Date().toISOString()}]`),
      chalk.green('SUCCESS'),
      ...args
    );
  },
  warn: (...args) => {
    const line = makeLine('WARN', args);
    writeToFile(line);
    console.log(
      chalk.gray(`[${new Date().toISOString()}]`),
      chalk.yellow('WARN'),
      ...args
    );
  },
  error: (...args) => {
    const line = makeLine('ERROR', args);
    writeToFile(line);
    console.log(
      chalk.gray(`[${new Date().toISOString()}]`),
      chalk.red('ERROR'),
      ...args
    );
  }
};
