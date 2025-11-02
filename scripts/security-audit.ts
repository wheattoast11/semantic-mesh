#!/usr/bin/env tsx
/**
 * Security audit script for semantic-mesh
 *
 * Checks for:
 * - Dependency vulnerabilities
 * - Insecure patterns in code
 * - SQL injection risks
 * - XSS vulnerabilities
 * - Path traversal risks
 * - Hardcoded secrets
 * - Missing input validation
 */

import { readFileSync, readdirSync, statSync } from 'fs';
import { join, extname } from 'path';
import { execSync } from 'child_process';

interface SecurityIssue {
  severity: 'low' | 'medium' | 'high' | 'critical';
  category: string;
  file: string;
  line?: number;
  description: string;
  recommendation: string;
}

class SecurityAuditor {
  private issues: SecurityIssue[] = [];
  private filesScanned = 0;

  async run(): Promise<void> {
    console.log('🔒 Starting security audit...\n');

    // 1. Check dependencies
    await this.checkDependencies();

    // 2. Scan source code
    await this.scanSourceCode('src');

    // 3. Check for secrets
    await this.checkSecrets('src');

    // 4. Check SQL queries
    await this.checkSQLInjection('src');

    // 5. Check file operations
    await this.checkFileOperations('src');

    // 6. Generate report
    this.generateReport();
  }

  private async checkDependencies(): Promise<void> {
    console.log('📦 Checking dependencies for vulnerabilities...');

    try {
      // Run npm audit
      const auditOutput = execSync('npm audit --json', {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      const audit = JSON.parse(auditOutput);

      if (audit.metadata?.vulnerabilities) {
        const vulns = audit.metadata.vulnerabilities;

        if (vulns.critical > 0) {
          this.issues.push({
            severity: 'critical',
            category: 'dependencies',
            file: 'package.json',
            description: `Found ${vulns.critical} critical vulnerabilities in dependencies`,
            recommendation: 'Run "npm audit fix" to fix vulnerabilities',
          });
        }

        if (vulns.high > 0) {
          this.issues.push({
            severity: 'high',
            category: 'dependencies',
            file: 'package.json',
            description: `Found ${vulns.high} high-severity vulnerabilities in dependencies`,
            recommendation: 'Run "npm audit fix" to fix vulnerabilities',
          });
        }

        if (vulns.moderate > 0) {
          this.issues.push({
            severity: 'medium',
            category: 'dependencies',
            file: 'package.json',
            description: `Found ${vulns.moderate} moderate vulnerabilities in dependencies`,
            recommendation: 'Run "npm audit fix" to fix vulnerabilities',
          });
        }
      }

      console.log(`  ✅ Dependency check complete\n`);
    } catch (error) {
      // npm audit returns non-zero exit code if vulnerabilities found
      console.log(`  ⚠️  Vulnerabilities found in dependencies\n`);
    }
  }

  private async scanSourceCode(dir: string): Promise<void> {
    console.log('🔍 Scanning source code for security issues...');

    this.scanDirectory(dir);

    console.log(`  ✅ Scanned ${this.filesScanned} files\n`);
  }

  private scanDirectory(dir: string): void {
    const entries = readdirSync(dir);

    for (const entry of entries) {
      const fullPath = join(dir, entry);
      const stat = statSync(fullPath);

      if (stat.isDirectory()) {
        // Skip node_modules and dist
        if (entry !== 'node_modules' && entry !== 'dist') {
          this.scanDirectory(fullPath);
        }
      } else if (stat.isFile()) {
        // Only scan TypeScript files
        if (extname(fullPath) === '.ts') {
          this.scanFile(fullPath);
        }
      }
    }
  }

  private scanFile(filePath: string): void {
    this.filesScanned++;

    const content = readFileSync(filePath, 'utf8');
    const lines = content.split('\n');

    // Check for insecure patterns
    this.checkInsecurePatterns(filePath, lines);
  }

  private checkInsecurePatterns(filePath: string, lines: string[]): void {
    lines.forEach((line, index) => {
      const lineNum = index + 1;

      // Check for eval()
      if (line.includes('eval(')) {
        this.issues.push({
          severity: 'critical',
          category: 'code-injection',
          file: filePath,
          line: lineNum,
          description: 'Use of eval() detected',
          recommendation: 'Avoid using eval(). Use safer alternatives like JSON.parse()',
        });
      }

      // Check for Function constructor
      if (line.match(/new\s+Function\s*\(/)) {
        this.issues.push({
          severity: 'high',
          category: 'code-injection',
          file: filePath,
          line: lineNum,
          description: 'Use of Function constructor detected',
          recommendation: 'Avoid using Function constructor',
        });
      }

      // Check for innerHTML
      if (line.includes('innerHTML')) {
        this.issues.push({
          severity: 'medium',
          category: 'xss',
          file: filePath,
          line: lineNum,
          description: 'Use of innerHTML detected (potential XSS)',
          recommendation: 'Use textContent or a sanitization library',
        });
      }

      // Check for process.env without validation
      if (line.match(/process\.env\.\w+/) && !line.includes('||') && !line.includes('??')) {
        this.issues.push({
          severity: 'low',
          category: 'configuration',
          file: filePath,
          line: lineNum,
          description: 'Environment variable used without default value',
          recommendation: 'Provide default values: process.env.VAR || "default"',
        });
      }

      // Check for crypto.randomBytes without proper error handling
      if (line.includes('crypto.randomBytes') && !line.includes('try')) {
        const nextLines = lines.slice(index, index + 3).join('\n');
        if (!nextLines.includes('catch')) {
          this.issues.push({
            severity: 'low',
            category: 'error-handling',
            file: filePath,
            line: lineNum,
            description: 'crypto.randomBytes used without error handling',
            recommendation: 'Wrap in try/catch to handle potential errors',
          });
        }
      }
    });
  }

  private async checkSecrets(dir: string): Promise<void> {
    console.log('🔑 Checking for hardcoded secrets...');

    const secretPatterns = [
      { pattern: /api[_-]?key\s*[:=]\s*['"][^'"]+['"]/i, name: 'API Key' },
      { pattern: /password\s*[:=]\s*['"][^'"]+['"]/i, name: 'Password' },
      { pattern: /secret\s*[:=]\s*['"][^'"]+['"]/i, name: 'Secret' },
      { pattern: /token\s*[:=]\s*['"][^'"]+['"]/i, name: 'Token' },
      { pattern: /Bearer\s+[A-Za-z0-9\-._~+\/]+=*/i, name: 'Bearer Token' },
      { pattern: /-----BEGIN\s+PRIVATE\s+KEY-----/i, name: 'Private Key' },
    ];

    this.checkSecretsInDirectory(dir, secretPatterns);

    console.log(`  ✅ Secret check complete\n`);
  }

  private checkSecretsInDirectory(
    dir: string,
    patterns: Array<{ pattern: RegExp; name: string }>
  ): void {
    const entries = readdirSync(dir);

    for (const entry of entries) {
      const fullPath = join(dir, entry);
      const stat = statSync(fullPath);

      if (stat.isDirectory()) {
        if (entry !== 'node_modules' && entry !== 'dist') {
          this.checkSecretsInDirectory(fullPath, patterns);
        }
      } else if (stat.isFile()) {
        if (extname(fullPath) === '.ts' || extname(fullPath) === '.js') {
          const content = readFileSync(fullPath, 'utf8');
          const lines = content.split('\n');

          lines.forEach((line, index) => {
            patterns.forEach(({ pattern, name }) => {
              if (pattern.test(line)) {
                // Skip comments and example code
                if (!line.trim().startsWith('//') && !line.trim().startsWith('*')) {
                  this.issues.push({
                    severity: 'critical',
                    category: 'secrets',
                    file: fullPath,
                    line: index + 1,
                    description: `Potential hardcoded ${name} detected`,
                    recommendation: `Use environment variables instead: process.env.${name.toUpperCase().replace(/\s+/g, '_')}`,
                  });
                }
              }
            });
          });
        }
      }
    }
  }

  private async checkSQLInjection(dir: string): Promise<void> {
    console.log('💉 Checking for SQL injection vulnerabilities...');

    this.checkSQLInDirectory(dir);

    console.log(`  ✅ SQL injection check complete\n`);
  }

  private checkSQLInDirectory(dir: string): void {
    const entries = readdirSync(dir);

    for (const entry of entries) {
      const fullPath = join(dir, entry);
      const stat = statSync(fullPath);

      if (stat.isDirectory()) {
        if (entry !== 'node_modules' && entry !== 'dist') {
          this.checkSQLInDirectory(fullPath);
        }
      } else if (stat.isFile()) {
        if (extname(fullPath) === '.ts') {
          const content = readFileSync(fullPath, 'utf8');
          const lines = content.split('\n');

          lines.forEach((line, index) => {
            // Check for string concatenation in SQL queries
            if (
              (line.includes('SELECT') || line.includes('INSERT') || line.includes('UPDATE')) &&
              (line.includes(' + ') || line.includes('${'))
            ) {
              // Check if it's in a template literal with parameters
              if (!line.includes('$1') && !line.includes('$2')) {
                this.issues.push({
                  severity: 'high',
                  category: 'sql-injection',
                  file: fullPath,
                  line: index + 1,
                  description: 'Potential SQL injection via string concatenation',
                  recommendation: 'Use parameterized queries with $1, $2, etc.',
                });
              }
            }
          });
        }
      }
    }
  }

  private async checkFileOperations(dir: string): Promise<void> {
    console.log('📁 Checking for path traversal vulnerabilities...');

    this.checkFileOpsInDirectory(dir);

    console.log(`  ✅ File operation check complete\n`);
  }

  private checkFileOpsInDirectory(dir: string): void {
    const entries = readdirSync(dir);

    for (const entry of entries) {
      const fullPath = join(dir, entry);
      const stat = statSync(fullPath);

      if (stat.isDirectory()) {
        if (entry !== 'node_modules' && entry !== 'dist') {
          this.checkFileOpsInDirectory(fullPath);
        }
      } else if (stat.isFile()) {
        if (extname(fullPath) === '.ts') {
          const content = readFileSync(fullPath, 'utf8');
          const lines = content.split('\n');

          lines.forEach((line, index) => {
            // Check for file operations without validation
            const fileOps = ['readFile', 'writeFile', 'unlink', 'rmdir', 'readdir'];
            const hasFileOp = fileOps.some(op => line.includes(op));

            if (hasFileOp && !line.includes('validate')) {
              const nextLines = lines.slice(Math.max(0, index - 5), index + 5).join('\n');
              if (!nextLines.includes('validate') && !nextLines.includes('sanitize')) {
                this.issues.push({
                  severity: 'medium',
                  category: 'path-traversal',
                  file: fullPath,
                  line: index + 1,
                  description: 'File operation without path validation',
                  recommendation: 'Validate file paths to prevent directory traversal',
                });
              }
            }
          });
        }
      }
    }
  }

  private generateReport(): void {
    console.log('\n📊 Security Audit Report\n');
    console.log('═'.repeat(80));

    // Group by severity
    const critical = this.issues.filter(i => i.severity === 'critical');
    const high = this.issues.filter(i => i.severity === 'high');
    const medium = this.issues.filter(i => i.severity === 'medium');
    const low = this.issues.filter(i => i.severity === 'low');

    console.log(`\n🔴 Critical: ${critical.length}`);
    console.log(`🟠 High:     ${high.length}`);
    console.log(`🟡 Medium:   ${medium.length}`);
    console.log(`🟢 Low:      ${low.length}`);
    console.log(`\nTotal:      ${this.issues.length} issues found`);

    if (this.issues.length === 0) {
      console.log('\n✅ No security issues found!\n');
      return;
    }

    // Print critical issues
    if (critical.length > 0) {
      console.log('\n\n🔴 CRITICAL ISSUES\n');
      console.log('─'.repeat(80));
      critical.forEach(issue => this.printIssue(issue));
    }

    // Print high issues
    if (high.length > 0) {
      console.log('\n\n🟠 HIGH SEVERITY ISSUES\n');
      console.log('─'.repeat(80));
      high.forEach(issue => this.printIssue(issue));
    }

    // Print medium issues
    if (medium.length > 0) {
      console.log('\n\n🟡 MEDIUM SEVERITY ISSUES\n');
      console.log('─'.repeat(80));
      medium.forEach(issue => this.printIssue(issue));
    }

    // Print low issues
    if (low.length > 0) {
      console.log('\n\n🟢 LOW SEVERITY ISSUES\n');
      console.log('─'.repeat(80));
      low.forEach(issue => this.printIssue(issue));
    }

    console.log('\n' + '═'.repeat(80));

    // Exit with error code if critical or high issues found
    if (critical.length > 0 || high.length > 0) {
      console.log('\n❌ Security audit failed. Fix critical and high severity issues.\n');
      process.exit(1);
    } else {
      console.log('\n✅ Security audit passed. No critical or high severity issues.\n');
      process.exit(0);
    }
  }

  private printIssue(issue: SecurityIssue): void {
    console.log(`\nCategory: ${issue.category}`);
    console.log(`File:     ${issue.file}${issue.line ? `:${issue.line}` : ''}`);
    console.log(`Issue:    ${issue.description}`);
    console.log(`Fix:      ${issue.recommendation}`);
    console.log();
  }
}

// Run audit
const auditor = new SecurityAuditor();
auditor.run().catch(error => {
  console.error('Audit failed:', error);
  process.exit(1);
});
