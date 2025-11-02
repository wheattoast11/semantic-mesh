/**
 * CLI commands for skill management
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { SkillLoader } from './loader.js';
import type { SkillSource } from './types.js';
import * as path from 'path';

/**
 * Create skill management CLI commands
 */
export function createSkillCommands(): Command {
  const skill = new Command('skill')
    .description('Manage Zero skills (install, activate, list)');

  // zero skill list
  skill
    .command('list')
    .description('List installed skills')
    .option('-a, --active', 'Show only active skills')
    .option('-v, --verbose', 'Show detailed information')
    .action(async (options) => {
      const loader = new SkillLoader();
      await loader.initialize();

      const skills = options.active ? loader.getActive() : loader.listInstalled();

      if (skills.length === 0) {
        console.log(chalk.yellow('No skills installed.'));
        console.log(chalk.gray('\nInstall a skill with: zero skill install <path>'));
        return;
      }

      console.log(chalk.bold('\nInstalled skills:\n'));

      for (const skill of skills) {
        const status = skill.active ? chalk.green('') : chalk.gray('Ë');
        const version = chalk.gray(`v${skill.manifest.version}`);
        const name = skill.active ? chalk.bold(skill.manifest.name) : skill.manifest.name;

        console.log(`  ${status} ${name} ${version} ${chalk.gray(`(${skill.manifest.id})`)}`);

        if (options.verbose) {
          if (skill.manifest.description) {
            console.log(`     ${chalk.gray(skill.manifest.description)}`);
          }
          console.log(`     ${chalk.gray('Capabilities:')} ${skill.manifest.capabilities.join(', ')}`);
          console.log(`     ${chalk.gray('Installed:')} ${new Date(skill.installedAt).toLocaleDateString()}`);
          if (skill.active && skill.activatedAt) {
            console.log(`     ${chalk.gray('Activated:')} ${new Date(skill.activatedAt).toLocaleDateString()}`);
          }
          console.log('');
        }
      }

      console.log('');
    });

  // zero skill install <source>
  skill
    .command('install <source>')
    .description('Install a skill from a path, URL, or marketplace')
    .option('--no-activate', 'Do not activate after installation')
    .action(async (source: string, options) => {
      const spinner = ora('Installing skill...').start();

      try {
        const loader = new SkillLoader({
          autoActivate: options.activate !== false,
        });
        await loader.initialize();

        // Determine source type
        const skillSource: SkillSource = parseSkillSource(source);

        const result = await loader.install(skillSource);

        if (result.success && result.skill) {
          spinner.succeed(chalk.green(`Installed ${result.skill.manifest.name} v${result.skill.manifest.version}`));

          console.log(chalk.gray(`\nAdded capabilities:`));
          for (const cap of result.skill.manifest.capabilities) {
            console.log(`  " ${cap}`);
          }

          if (result.warnings && result.warnings.length > 0) {
            console.log(chalk.yellow('\nWarnings:'));
            for (const warning of result.warnings) {
              console.log(chalk.yellow(`    ${warning}`));
            }
          }

          if (result.skill.active) {
            console.log(chalk.green('\n Skill activated'));
          }
        } else {
          spinner.fail(chalk.red('Installation failed'));
          if (result.error) {
            console.error(chalk.red(`\nError: ${result.error}`));
          }
          process.exit(1);
        }
      } catch (error: any) {
        spinner.fail(chalk.red('Installation failed'));
        console.error(chalk.red(`\nError: ${error.message}`));
        process.exit(1);
      }
    });

  // zero skill uninstall <id>
  skill
    .command('uninstall <id>')
    .description('Uninstall a skill')
    .option('-f, --force', 'Force uninstall even if active')
    .action(async (id: string, options) => {
      const spinner = ora('Uninstalling skill...').start();

      try {
        const loader = new SkillLoader();
        await loader.initialize();

        const existing = loader.get(id);
        if (!existing) {
          spinner.fail(chalk.red(`Skill not found: ${id}`));
          process.exit(1);
        }

        if (existing.active && !options.force) {
          spinner.fail(chalk.yellow('Skill is active'));
          console.log(chalk.yellow('\nDeactivate first with: zero skill deactivate ' + id));
          console.log(chalk.gray('Or use --force to uninstall anyway'));
          process.exit(1);
        }

        await loader.uninstall(id);

        spinner.succeed(chalk.green(`Uninstalled ${existing.manifest.name}`));
      } catch (error: any) {
        spinner.fail(chalk.red('Uninstall failed'));
        console.error(chalk.red(`\nError: ${error.message}`));
        process.exit(1);
      }
    });

  // zero skill activate <id>
  skill
    .command('activate <id>')
    .description('Activate a skill')
    .action(async (id: string) => {
      const spinner = ora('Activating skill...').start();

      try {
        const loader = new SkillLoader();
        await loader.initialize();

        const existing = loader.get(id);
        if (!existing) {
          spinner.fail(chalk.red(`Skill not found: ${id}`));
          process.exit(1);
        }

        if (existing.active) {
          spinner.info(chalk.yellow(`Skill ${existing.manifest.name} is already active`));
          return;
        }

        await loader.activate(id);

        spinner.succeed(chalk.green(`Activated ${existing.manifest.name}`));
      } catch (error: any) {
        spinner.fail(chalk.red('Activation failed'));
        console.error(chalk.red(`\nError: ${error.message}`));
        process.exit(1);
      }
    });

  // zero skill deactivate <id>
  skill
    .command('deactivate <id>')
    .description('Deactivate a skill')
    .action(async (id: string) => {
      const spinner = ora('Deactivating skill...').start();

      try {
        const loader = new SkillLoader();
        await loader.initialize();

        const existing = loader.get(id);
        if (!existing) {
          spinner.fail(chalk.red(`Skill not found: ${id}`));
          process.exit(1);
        }

        if (!existing.active) {
          spinner.info(chalk.yellow(`Skill ${existing.manifest.name} is already inactive`));
          return;
        }

        await loader.deactivate(id);

        spinner.succeed(chalk.green(`Deactivated ${existing.manifest.name}`));
      } catch (error: any) {
        spinner.fail(chalk.red('Deactivation failed'));
        console.error(chalk.red(`\nError: ${error.message}`));
        process.exit(1);
      }
    });

  // zero skill reload <id>
  skill
    .command('reload <id>')
    .description('Reload a skill (uninstall and reinstall)')
    .action(async (id: string) => {
      const spinner = ora('Reloading skill...').start();

      try {
        const loader = new SkillLoader();
        await loader.initialize();

        const existing = loader.get(id);
        if (!existing) {
          spinner.fail(chalk.red(`Skill not found: ${id}`));
          process.exit(1);
        }

        const result = await loader.reload(id);

        if (result.success && result.skill) {
          spinner.succeed(chalk.green(`Reloaded ${result.skill.manifest.name} v${result.skill.manifest.version}`));

          if (result.warnings && result.warnings.length > 0) {
            console.log(chalk.yellow('\nWarnings:'));
            for (const warning of result.warnings) {
              console.log(chalk.yellow(`    ${warning}`));
            }
          }
        } else {
          spinner.fail(chalk.red('Reload failed'));
          if (result.error) {
            console.error(chalk.red(`\nError: ${result.error}`));
          }
          process.exit(1);
        }
      } catch (error: any) {
        spinner.fail(chalk.red('Reload failed'));
        console.error(chalk.red(`\nError: ${error.message}`));
        process.exit(1);
      }
    });

  // zero skill search <query>
  skill
    .command('search <query>')
    .description('Search marketplace for skills')
    .option('-c, --capability <capability>', 'Filter by capability')
    .option('--verified', 'Show only verified publishers')
    .action(async (query: string, options) => {
      const spinner = ora('Searching marketplace...').start();

      try {
        // TODO: Implement marketplace search
        spinner.fail(chalk.yellow('Marketplace search not yet implemented'));
        console.log(chalk.gray('\nComing soon: Browse and install skills from the marketplace'));
      } catch (error: any) {
        spinner.fail(chalk.red('Search failed'));
        console.error(chalk.red(`\nError: ${error.message}`));
        process.exit(1);
      }
    });

  // zero skill info <id>
  skill
    .command('info <id>')
    .description('Show detailed information about a skill')
    .action(async (id: string) => {
      try {
        const loader = new SkillLoader();
        await loader.initialize();

        const skill = loader.get(id);
        if (!skill) {
          console.error(chalk.red(`\nSkill not found: ${id}`));
          process.exit(1);
        }

        const manifest = skill.manifest;

        console.log(chalk.bold(`\n${manifest.name}`), chalk.gray(`v${manifest.version}`));
        console.log(chalk.gray(manifest.id));

        if (manifest.description) {
          console.log(`\n${manifest.description}`);
        }

        if (manifest.author) {
          console.log(`\n${chalk.gray('Author:')} ${manifest.author}`);
        }

        if (manifest.homepage) {
          console.log(`${chalk.gray('Homepage:')} ${manifest.homepage}`);
        }

        if (manifest.license) {
          console.log(`${chalk.gray('License:')} ${manifest.license}`);
        }

        console.log(`\n${chalk.gray('Status:')} ${skill.active ? chalk.green('Active') : chalk.gray('Inactive')}`);
        console.log(`${chalk.gray('Installed:')} ${new Date(skill.installedAt).toLocaleString()}`);

        if (skill.activatedAt) {
          console.log(`${chalk.gray('Activated:')} ${new Date(skill.activatedAt).toLocaleString()}`);
        }

        console.log(`\n${chalk.gray('Capabilities:')}`);
        for (const cap of manifest.capabilities) {
          console.log(`  " ${cap}`);
        }

        if (manifest.endpoints && manifest.endpoints.length > 0) {
          console.log(`\n${chalk.gray('Endpoints:')}`);
          for (const endpoint of manifest.endpoints) {
            console.log(`  " ${endpoint.url} ${chalk.gray(`(priority: ${endpoint.priority || 0})`)}`);
          }
        }

        if (manifest.tools && manifest.tools.length > 0) {
          console.log(`\n${chalk.gray('Tools:')}`);
          for (const tool of manifest.tools) {
            console.log(`  " ${tool.name} ${chalk.gray(`(${tool.type})`)}`);
          }
        }

        console.log(`\n${chalk.gray('Install path:')} ${skill.installPath}`);

        console.log('');
      } catch (error: any) {
        console.error(chalk.red(`\nError: ${error.message}`));
        process.exit(1);
      }
    });

  return skill;
}

/**
 * Parse skill source string to SkillSource type
 */
function parseSkillSource(source: string): SkillSource {
  // Check if it's a URL
  if (source.startsWith('http://') || source.startsWith('https://')) {
    return { type: 'url', url: source };
  }

  // Check if it's a GitHub repo (format: github:owner/repo or owner/repo)
  const githubMatch = source.match(/^(?:github:)?([^/]+)\/([^@#]+)(?:[@#](.+))?$/);
  if (githubMatch) {
    return {
      type: 'github',
      repo: `${githubMatch[1]}/${githubMatch[2]}`,
      ref: githubMatch[3],
    };
  }

  // Check if it's a marketplace ID (no path separators, no dots except version)
  if (/^[a-z0-9-]+(?:@[\d.]+)?$/.test(source)) {
    const [skillId, version] = source.split('@');
    return { type: 'marketplace', skillId, version };
  }

  // Default to local path
  return { type: 'local', path: path.resolve(source) };
}
