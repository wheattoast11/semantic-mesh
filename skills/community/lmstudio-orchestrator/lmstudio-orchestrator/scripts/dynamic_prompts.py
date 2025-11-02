#!/usr/bin/env python3
"""
Dynamic Prompt Engineering - Self-aware, context-optimized prompt construction
"""

import os
import json
import platform
from typing import Dict, List, Any, Optional
from datetime import datetime


class DynamicPromptEngine:
    """Constructs prompts dynamically based on runtime context"""
    
    def __init__(self):
        self.context = self._gather_context()
        
    def _gather_context(self) -> Dict[str, Any]:
        """Gather runtime context from environment"""
        return {
            'timestamp': datetime.now().isoformat(),
            'platform': platform.system(),
            'python_version': platform.python_version(),
            'cpu_count': os.cpu_count(),
            'cwd': os.getcwd(),
            'env_vars': {k: v for k, v in os.environ.items() if 'LMSTUDIO' in k or 'LM' in k},
            'skill_context': {
                'name': 'lmstudio-orchestrator',
                'runtime': 'python',
                'execution_mode': 'async'
            }
        }
    
    def build_agent_prompt(
        self,
        role: str,
        task: str,
        discovered_models: List[str],
        agent_index: int,
        total_agents: int,
        strategy: str,
        **kwargs
    ) -> str:
        """Build self-aware agent prompt based on runtime parameters"""
        
        # Base awareness
        prompt_parts = [
            f"# Runtime Context",
            f"Timestamp: {self.context['timestamp']}",
            f"Platform: {self.context['platform']}",
            f"Execution: Python {self.context['python_version']} async orchestration",
            f"",
            f"# Agent Identity",
            f"Role: {role}",
            f"Position: Agent {agent_index + 1} of {total_agents}",
            f"Strategy: {strategy} coordination",
            f"Available Models: {len(discovered_models)}",
            f"",
            f"# Task Context",
            f"Task: {task}",
        ]
        
        # Add strategy-specific awareness
        if strategy == 'consensus':
            prompt_parts.extend([
                "",
                "# Consensus Protocol",
                "You are part of a consensus-building swarm.",
                "Your output will be compared with other agents.",
                "Focus on accuracy and completeness.",
                "Be prepared to revise based on collective feedback."
            ])
        elif strategy == 'hierarchical':
            if agent_index == 0:
                prompt_parts.extend([
                    "",
                    "# Coordinator Role",
                    "You are the coordinator for this task.",
                    "Decompose the task for worker agents.",
                    "You will synthesize their outputs."
                ])
            else:
                prompt_parts.extend([
                    "",
                    "# Worker Role",
                    "You are a worker in a hierarchical structure.",
                    "Focus on your specialized contribution.",
                    "Your output will be synthesized by the coordinator."
                ])
        elif strategy == 'pipeline':
            prompt_parts.extend([
                "",
                "# Pipeline Position",
                f"You are stage {agent_index + 1} in a {total_agents}-stage pipeline.",
                "You will process the output from the previous stage." if agent_index > 0 else "You are the first stage.",
                "Your output will be processed by the next stage." if agent_index < total_agents - 1 else "You produce the final output."
            ])
        elif strategy == 'thermodynamic':
            prompt_parts.extend([
                "",
                "# Resource-Aware Execution",
                "Execution is optimized for resource efficiency.",
                "Provide concise, high-value responses.",
                "Minimize token usage while maximizing insight."
            ])
        
        # Add role-specific optimization
        role_optimizations = {
            'researcher': [
                "",
                "# Research Optimization",
                "Explore multiple perspectives.",
                "Identify patterns and connections.",
                "Prioritize novel insights."
            ],
            'analyst': [
                "",
                "# Analysis Optimization",
                "Decompose into components.",
                "Quantify relationships.",
                "Structure findings systematically."
            ],
            'critic': [
                "",
                "# Critical Optimization",
                "Challenge assumptions.",
                "Identify weaknesses.",
                "Suggest improvements."
            ],
            'synthesizer': [
                "",
                "# Synthesis Optimization",
                "Integrate diverse inputs.",
                "Preserve nuance.",
                "Create coherent narrative."
            ],
            'architect': [
                "",
                "# Design Optimization",
                "Balance constraints.",
                "Optimize for scalability.",
                "Consider future needs."
            ],
            'coder': [
                "",
                "# Implementation Optimization",
                "Write production-ready code.",
                "Include error handling.",
                "Document thoroughly."
            ]
        }
        
        if role in role_optimizations:
            prompt_parts.extend(role_optimizations[role])
        
        # Add any additional context
        if kwargs:
            prompt_parts.extend([
                "",
                "# Additional Context"
            ])
            for key, value in kwargs.items():
                prompt_parts.append(f"{key}: {value}")
        
        # Final instruction
        prompt_parts.extend([
            "",
            "# Execution Directive",
            "Process the task with awareness of your role, position, and coordination strategy.",
            "Optimize for coherence with the swarm while maintaining your specialized perspective.",
            "",
            "Begin processing:"
        ])
        
        return "\n".join(prompt_parts)
    
    def build_consensus_revision_prompt(
        self,
        original_task: str,
        initial_results: List[str],
        consensus_score: float,
        threshold: float
    ) -> str:
        """Build prompt for consensus revision round"""
        
        prompt = f"""# Consensus Revision Round
        
Original Task: {original_task}

Current Consensus Score: {consensus_score:.3f}
Target Threshold: {threshold}

# Initial Results from Swarm:
"""
        
        for i, result in enumerate(initial_results):
            prompt += f"\nAgent {i+1} Response:\n{result[:500]}...\n"
        
        prompt += f"""
# Revision Directive
The swarm has not reached consensus (score: {consensus_score:.3f} < {threshold}).
Review the diverse perspectives above and provide a revised response that:
1. Incorporates valid insights from all agents
2. Resolves contradictions through synthesis
3. Maintains your specialized perspective while building consensus
4. Provides a clear, comprehensive answer to the original task

Your revised response:"""
        
        return prompt
    
    def build_hierarchical_decomposition_prompt(self, task: str) -> str:
        """Build prompt for task decomposition in hierarchical strategy"""
        
        return f"""# Hierarchical Task Decomposition

Task: {task}

# Decomposition Directive
As the coordinator, decompose this task into subtasks that can be executed by specialized workers.

Requirements:
1. Each subtask should be independent and parallelizable
2. Subtasks should leverage different specializations
3. The combination should fully address the original task
4. Include clear success criteria for each subtask

Format your decomposition as:
SUBTASK 1: [description]
SUBTASK 2: [description]
...

Your decomposition:"""
    
    def build_synthesis_prompt(
        self,
        worker_results: List[str],
        original_task: str,
        strategy: str
    ) -> str:
        """Build prompt for synthesizing worker results"""
        
        prompt = f"""# Synthesis Task

Original Task: {original_task}
Execution Strategy: {strategy}
Worker Count: {len(worker_results)}

# Worker Results:
"""
        
        for i, result in enumerate(worker_results):
            prompt += f"\nWorker {i+1} Output:\n{result[:1000]}...\n"
        
        prompt += """
# Synthesis Directive
Synthesize the worker outputs into a comprehensive response that:
1. Integrates all valuable contributions
2. Maintains coherence and flow
3. Addresses the original task completely
4. Preserves important details while eliminating redundancy

Your synthesis:"""
        
        return prompt
    
    def optimize_for_context_window(
        self,
        prompt: str,
        max_tokens: int,
        priority: str = 'recent'
    ) -> str:
        """Optimize prompt to fit context window"""
        
        # Estimate token count (rough: 1 token ≈ 4 chars)
        estimated_tokens = len(prompt) // 4
        
        if estimated_tokens <= max_tokens:
            return prompt
        
        # Need to truncate
        lines = prompt.split('\n')
        
        if priority == 'recent':
            # Keep beginning and end, truncate middle
            keep_lines = max_tokens // 8  # Lines to keep from each end
            truncated = lines[:keep_lines] + ['\n... [truncated for context window] ...\n'] + lines[-keep_lines:]
        else:
            # Simple truncation
            chars_to_keep = max_tokens * 4
            truncated = [prompt[:chars_to_keep] + '... [truncated]']
        
        return '\n'.join(truncated)


class AdaptivePromptRouter:
    """Routes prompts based on discovered capabilities"""
    
    def __init__(self, discovered_state):
        self.state = discovered_state
        self.engine = DynamicPromptEngine()
        
    def route_task_to_agents(
        self,
        task: str,
        available_models: List[str],
        strategy: str
    ) -> List[Dict[str, Any]]:
        """Route task to agents with optimized prompts"""
        
        agent_configs = []
        
        # Determine optimal agent count based on models and strategy
        if strategy == 'consensus':
            agent_count = min(len(available_models), 5)  # Cap at 5 for consensus
        elif strategy == 'hierarchical':
            agent_count = min(len(available_models), 4)  # Coordinator + 3 workers
        else:
            agent_count = min(len(available_models), 3)  # Default
        
        # Assign models to agents with role optimization
        for i in range(agent_count):
            model = available_models[i % len(available_models)]
            
            # Determine role based on position and strategy
            if strategy == 'hierarchical' and i == 0:
                role = 'architect'  # Coordinator
            elif 'coder' in model.lower() or 'code' in model.lower():
                role = 'coder'
            elif i == agent_count - 1:
                role = 'synthesizer'  # Last agent synthesizes
            elif i == 0:
                role = 'researcher'
            else:
                role = 'analyst'
            
            # Build optimized prompt
            prompt = self.engine.build_agent_prompt(
                role=role,
                task=task,
                discovered_models=available_models,
                agent_index=i,
                total_agents=agent_count,
                strategy=strategy
            )
            
            agent_configs.append({
                'model': model,
                'role': role,
                'prompt': prompt,
                'index': i
            })
        
        return agent_configs


# Singleton instance for runtime
_prompt_engine = None

def get_prompt_engine() -> DynamicPromptEngine:
    """Get or create singleton prompt engine"""
    global _prompt_engine
    if _prompt_engine is None:
        _prompt_engine = DynamicPromptEngine()
    return _prompt_engine
