
import chalk from 'chalk';

export function log(...args) {
  const ts = new Date().toISOString();
  console.log(chalk.gray(`[${ts}]`), ...args);
}

export const logger = {
  info: (...args) => {
    const ts = new Date().toISOString();
    console.log(chalk.gray(`[${ts}]`), chalk.cyan('INFO'), ...args);
  },
  success: (...args) => {
    const ts = new Date().toISOString();
    console.log(chalk.gray(`[${ts}]`), chalk.green('SUCCESS'), ...args);
  },
  warn: (...args) => {
    const ts = new Date().toISOString();
    console.log(chalk.gray(`[${ts}]`), chalk.yellow('WARN'), ...args);
  },
  error: (...args) => {
    const ts = new Date().toISOString();
    console.log(chalk.gray(`[${ts}]`), chalk.red('ERROR'), ...args);
  }
};
