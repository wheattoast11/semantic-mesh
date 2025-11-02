#!/usr/bin/env python3
"""
Deterministic Orchestrator - Main orchestration engine with constraint validation
"""

import asyncio
import json
import logging
import time
from typing import Dict, List, Optional, Any, Union
from dataclasses import dataclass, field
from enum import Enum

from discovery import LMStudioDiscovery, LMStudioState
from constraints import AgentRegistry, ConfigurationSchema, create_default_schema
from composer import CombinatorialComposer, SwarmConfiguration, ExecutionStrategy

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


@dataclass
class ExecutionResult:
    """Result from orchestration execution"""
    final_result: str
    agent_results: List[Dict]
    consensus_score: float
    total_tokens: int
    execution_time: float
    strategy_used: str
    metadata: Dict[str, Any] = field(default_factory=dict)


class DeterministicOrchestrator:
    """Main orchestrator with deterministic configuration"""
    
    def __init__(self):
        self.discovery = LMStudioDiscovery()
        self.registry = AgentRegistry()
        self.schema = create_default_schema()
        self.composer = None
        self.state: Optional[LMStudioState] = None
        self.swarm_config: Optional[SwarmConfiguration] = None
        
    async def discover(self, force_refresh: bool = False) -> LMStudioState:
        """Phase 1: Discover LMStudio state"""
        logger.info("Phase 1: Discovery")
        
        async with self.discovery:
            self.state = await self.discovery.introspect(force_refresh)
            
        # Initialize composer with discovered state
        self.composer = CombinatorialComposer(self.registry, self.state)
        
        logger.info(f"Discovered {len(self.state.models)} models at {self.state.endpoint}")
        return self.state
    
    async def compose(
        self,
        query: str,
        constraints: Optional[Dict[str, Any]] = None
    ) -> SwarmConfiguration:
        """Phase 2: Compose swarm configuration"""
        logger.info("Phase 2: Composition")
        
        if not self.state:
            await self.discover()
        
        if not self.composer:
            self.composer = CombinatorialComposer(self.registry, self.state)
        
        # Compose swarm
        self.swarm_config = self.composer.compose_swarm(query, constraints)
        
        # Validate configuration
        config_dict = self.swarm_config.to_dict()
        valid, errors = self.schema.validate(config_dict)
        
        if not valid:
            logger.error(f"Configuration validation failed: {errors}")
            # Apply corrections
            config_dict = self.schema.enforce_constraints(config_dict)
            # Re-validate
            valid, errors = self.schema.validate(config_dict)
            if not valid:
                raise ValueError(f"Cannot create valid configuration: {errors}")
        
        logger.info(f"Composed swarm with {len(self.swarm_config.agents)} agents, "
                   f"strategy: {self.swarm_config.strategy.value}")
        
        return self.swarm_config
    
    async def execute(
        self,
        swarm_config: Optional[SwarmConfiguration] = None
    ) -> ExecutionResult:
        """Phase 3: Execute orchestration"""
        logger.info("Phase 3: Execution")
        
        if not swarm_config:
            swarm_config = self.swarm_config
            
        if not swarm_config:
            raise RuntimeError("No swarm configuration available")
        
        start_time = time.time()
        
        # Create swarm from configuration
        swarm = await self._create_swarm(swarm_config)
        
        # Execute based on strategy
        result = await self._execute_strategy(swarm, swarm_config)
        
        execution_time = time.time() - start_time
        
        return ExecutionResult(
            final_result=result['synthesis'],
            agent_results=result['agent_results'],
            consensus_score=result.get('consensus', 0.0),
            total_tokens=result.get('total_tokens', 0),
            execution_time=execution_time,
            strategy_used=swarm_config.strategy.value,
            metadata=swarm_config.metadata
        )
    
    async def orchestrate(
        self,
        query: str,
        constraints: Optional[Dict[str, Any]] = None
    ) -> ExecutionResult:
        """Complete orchestration pipeline"""
        
        # Phase 1: Discovery
        if not self.state:
            await self.discover()
        
        # Phase 2: Composition  
        swarm_config = await self.compose(query, constraints)
        
        # Phase 3: Execution
        result = await self.execute(swarm_config)
        
        return result
    
    async def _create_swarm(self, config: SwarmConfiguration) -> 'Swarm':
        """Create swarm from configuration"""
        from orchestrator import Agent, AgentConfig, Swarm, LMStudioOrchestrator
        
        # Create base orchestrator
        base_orch = LMStudioOrchestrator(
            base_url=self.state.endpoint,
            max_agents=20
        )
        
        # Create agents
        agents = {}
        for i, agent_config in enumerate(config.agents):
            agent_id = f"{agent_config['role']}_{i}"
            
            config_obj = AgentConfig(
                model=agent_config['model'],
                role=agent_config['role'],
                temperature=agent_config.get('temperature', 0.7),
                system_prompt=agent_config.get('system_prompt', ''),
                max_tokens=agent_config.get('max_tokens', 4096)
            )
            
            agent = Agent(agent_id, config_obj, base_orch)
            agents[agent_id] = agent
            base_orch.agents[agent_id] = agent
        
        # Create swarm
        swarm = Swarm(agents, base_orch)
        return swarm
    
    async def _execute_strategy(
        self,
        swarm: 'Swarm',
        config: SwarmConfiguration
    ) -> Dict[str, Any]:
        """Execute swarm with specified strategy"""
        
        # Get query from metadata
        query = config.metadata.get('query', 'Execute task')
        
        # Map strategy to execution
        if config.strategy == ExecutionStrategy.PARALLEL:
            return await self._execute_parallel(swarm, query, config)
        elif config.strategy == ExecutionStrategy.SEQUENTIAL:
            return await self._execute_sequential(swarm, query, config)
        elif config.strategy == ExecutionStrategy.PIPELINE:
            return await self._execute_pipeline(swarm, query, config)
        elif config.strategy == ExecutionStrategy.CONSENSUS:
            return await self._execute_consensus(swarm, query, config)
        elif config.strategy == ExecutionStrategy.HIERARCHICAL:
            return await self._execute_hierarchical(swarm, query, config)
        elif config.strategy == ExecutionStrategy.THERMODYNAMIC:
            return await self._execute_thermodynamic(swarm, query, config)
        elif config.strategy == ExecutionStrategy.SEMANTIC:
            return await self._execute_semantic(swarm, query, config)
        elif config.strategy == ExecutionStrategy.COMBINATORIAL:
            return await self._execute_combinatorial(swarm, query, config)
        else:
            # Fallback to parallel
            return await self._execute_parallel(swarm, query, config)
    
    async def _execute_parallel(
        self,
        swarm: 'Swarm',
        query: str,
        config: SwarmConfiguration
    ) -> Dict[str, Any]:
        """Execute agents in parallel"""
        logger.info("Executing PARALLEL strategy")
        
        tasks = []
        for agent in swarm.agents.values():
            tasks.append(agent.execute(query))
        
        results = await asyncio.gather(*tasks, return_exceptions=True)
        
        # Process results
        agent_results = []
        total_tokens = 0
        
        for i, result in enumerate(results):
            if not isinstance(result, Exception):
                agent_results.append({
                    'agent': list(swarm.agents.keys())[i],
                    'content': result.content,
                    'tokens': result.tokens_used
                })
                total_tokens += result.tokens_used
        
        # Synthesize
        synthesis = self._synthesize_results(agent_results, 'parallel')
        
        return {
            'synthesis': synthesis,
            'agent_results': agent_results,
            'total_tokens': total_tokens,
            'consensus': 1.0
        }
    
    async def _execute_sequential(
        self,
        swarm: 'Swarm',
        query: str,
        config: SwarmConfiguration
    ) -> Dict[str, Any]:
        """Execute agents sequentially"""
        logger.info("Executing SEQUENTIAL strategy")
        
        agent_results = []
        total_tokens = 0
        current_context = {'query': query}
        
        for agent_id, agent in swarm.agents.items():
            # Add previous result to context
            if agent_results:
                current_context['previous'] = agent_results[-1]['content']
            
            result = await agent.execute(query, context=current_context)
            
            agent_results.append({
                'agent': agent_id,
                'content': result.content,
                'tokens': result.tokens_used
            })
            total_tokens += result.tokens_used
        
        # Last result is synthesis
        synthesis = agent_results[-1]['content'] if agent_results else ""
        
        return {
            'synthesis': synthesis,
            'agent_results': agent_results,
            'total_tokens': total_tokens,
            'consensus': 1.0
        }
    
    async def _execute_pipeline(
        self,
        swarm: 'Swarm',
        query: str,
        config: SwarmConfiguration
    ) -> Dict[str, Any]:
        """Execute as pipeline"""
        logger.info("Executing PIPELINE strategy")
        
        agent_results = []
        total_tokens = 0
        current_input = query
        
        for agent_id, agent in swarm.agents.items():
            result = await agent.execute(current_input)
            
            agent_results.append({
                'agent': agent_id,
                'content': result.content,
                'tokens': result.tokens_used
            })
            
            total_tokens += result.tokens_used
            current_input = result.content  # Pass to next agent
        
        # Final output is synthesis
        synthesis = agent_results[-1]['content'] if agent_results else ""
        
        return {
            'synthesis': synthesis,
            'agent_results': agent_results,
            'total_tokens': total_tokens,
            'consensus': 1.0
        }
    
    async def _execute_consensus(
        self,
        swarm: 'Swarm',
        query: str,
        config: SwarmConfiguration
    ) -> Dict[str, Any]:
        """Execute with consensus building"""
        logger.info("Executing CONSENSUS strategy")
        
        threshold = config.parameters.get('threshold', 0.8)
        rounds = config.parameters.get('rounds', 2)
        
        # Round 1: Parallel execution
        round1_results = await self._execute_parallel(swarm, query, config)
        
        # Calculate initial consensus
        consensus = self._calculate_consensus(round1_results['agent_results'])
        
        if consensus >= threshold:
            return round1_results
        
        # Round 2: Revise with context
        logger.info(f"Consensus {consensus:.2f} below threshold, executing round 2")
        
        context = {
            'initial_results': [r['content'] for r in round1_results['agent_results']],
            'consensus': consensus
        }
        
        revision_query = f"Given initial results, provide revised answer to: {query}"
        
        tasks = []
        for agent in swarm.agents.values():
            tasks.append(agent.execute(revision_query, context=context))
        
        results = await asyncio.gather(*tasks)
        
        # Process revised results
        agent_results = []
        total_tokens = round1_results['total_tokens']
        
        for i, result in enumerate(results):
            agent_results.append({
                'agent': list(swarm.agents.keys())[i],
                'content': result.content,
                'tokens': result.tokens_used
            })
            total_tokens += result.tokens_used
        
        # Recalculate consensus
        consensus = self._calculate_consensus(agent_results)
        synthesis = self._synthesize_results(agent_results, 'consensus')
        
        return {
            'synthesis': synthesis,
            'agent_results': agent_results,
            'total_tokens': total_tokens,
            'consensus': consensus
        }
    
    async def _execute_hierarchical(
        self,
        swarm: 'Swarm',
        query: str,
        config: SwarmConfiguration
    ) -> Dict[str, Any]:
        """Execute with hierarchical coordination"""
        logger.info("Executing HIERARCHICAL strategy")
        
        agents_list = list(swarm.agents.values())
        
        # First agent is coordinator
        coordinator = agents_list[0]
        workers = agents_list[1:] if len(agents_list) > 1 else []
        
        # Coordinator decomposes task
        decomposition = await coordinator.execute(f"Decompose this task: {query}")
        
        agent_results = [{
            'agent': coordinator.id,
            'content': decomposition.content,
            'tokens': decomposition.tokens_used
        }]
        total_tokens = decomposition.tokens_used
        
        # Workers execute in parallel
        if workers:
            tasks = [w.execute(decomposition.content) for w in workers]
            worker_results = await asyncio.gather(*tasks)
            
            for i, result in enumerate(worker_results):
                agent_results.append({
                    'agent': workers[i].id,
                    'content': result.content,
                    'tokens': result.tokens_used
                })
                total_tokens += result.tokens_used
        
        # Coordinator synthesizes
        synthesis_context = {
            'worker_results': [r['content'] for r in agent_results[1:]]
        }
        
        synthesis = await coordinator.execute(
            "Synthesize the results",
            context=synthesis_context
        )
        
        return {
            'synthesis': synthesis.content,
            'agent_results': agent_results,
            'total_tokens': total_tokens + synthesis.tokens_used,
            'consensus': 1.0
        }
    
    async def _execute_thermodynamic(
        self,
        swarm: 'Swarm',
        query: str,
        config: SwarmConfiguration
    ) -> Dict[str, Any]:
        """Execute with thermodynamic optimization"""
        logger.info("Executing THERMODYNAMIC strategy")
        
        # Use energy function to select agents
        energy_threshold = config.parameters.get('energy_threshold', 0.5)
        
        agent_results = []
        total_tokens = 0
        remaining_query = query
        
        for agent in swarm.agents.values():
            # Calculate energy (simplified)
            energy = (agent.execution_count + 1) / (agent.total_tokens + 1)
            
            if energy < energy_threshold:
                result = await agent.execute(remaining_query)
                
                agent_results.append({
                    'agent': agent.id,
                    'content': result.content,
                    'tokens': result.tokens_used,
                    'energy': energy
                })
                
                total_tokens += result.tokens_used
                
                # Update remaining query
                if 'complete' in result.content.lower():
                    break
                    
                remaining_query = f"Continue from: {result.content[:200]}..."
        
        synthesis = self._synthesize_results(agent_results, 'thermodynamic')
        
        return {
            'synthesis': synthesis,
            'agent_results': agent_results,
            'total_tokens': total_tokens,
            'consensus': 1.0
        }
    
    async def _execute_semantic(
        self,
        swarm: 'Swarm',
        query: str,
        config: SwarmConfiguration
    ) -> Dict[str, Any]:
        """Execute with semantic field navigation"""
        logger.info("Executing SEMANTIC strategy")
        
        # Simplified semantic execution
        # Would use SemanticNavigator in full implementation
        
        # Execute agents based on semantic similarity
        agent_results = []
        total_tokens = 0
        
        for agent in swarm.agents.values():
            # Check if agent role semantically matches query
            if self._semantic_match(agent.config.role, query):
                result = await agent.execute(query)
                
                agent_results.append({
                    'agent': agent.id,
                    'content': result.content,
                    'tokens': result.tokens_used
                })
                
                total_tokens += result.tokens_used
        
        synthesis = self._synthesize_results(agent_results, 'semantic')
        
        return {
            'synthesis': synthesis,
            'agent_results': agent_results,
            'total_tokens': total_tokens,
            'consensus': self._calculate_consensus(agent_results)
        }
    
    async def _execute_combinatorial(
        self,
        swarm: 'Swarm',
        query: str,
        config: SwarmConfiguration
    ) -> Dict[str, Any]:
        """Execute with combinatorial exploration"""
        logger.info("Executing COMBINATORIAL strategy")
        
        combinations = config.parameters.get('combinations', 'pairwise')
        agents_list = list(swarm.agents.values())
        agent_results = []
        total_tokens = 0
        
        if combinations == 'pairwise' and len(agents_list) >= 2:
            # Execute pairwise combinations
            for i in range(len(agents_list)):
                for j in range(i + 1, len(agents_list)):
                    # Agents collaborate
                    result1 = await agents_list[i].execute(query)
                    context = {'partner_response': result1.content}
                    result2 = await agents_list[j].execute(query, context=context)
                    
                    agent_results.append({
                        'agent': f"{agents_list[i].id}+{agents_list[j].id}",
                        'content': f"{result1.content}\n---\n{result2.content}",
                        'tokens': result1.tokens_used + result2.tokens_used
                    })
                    
                    total_tokens += result1.tokens_used + result2.tokens_used
        else:
            # Fallback to parallel
            return await self._execute_parallel(swarm, query, config)
        
        synthesis = self._synthesize_results(agent_results, 'combinatorial')
        
        return {
            'synthesis': synthesis,
            'agent_results': agent_results,
            'total_tokens': total_tokens,
            'consensus': self._calculate_consensus(agent_results)
        }
    
    def _synthesize_results(self, agent_results: List[Dict], strategy: str) -> str:
        """Synthesize results into final output"""
        
        if not agent_results:
            return "No results to synthesize"
        
        if len(agent_results) == 1:
            return agent_results[0]['content']
        
        # Build synthesis
        synthesis = f"Synthesis ({strategy} strategy):\n\n"
        
        for result in agent_results:
            synthesis += f"[{result['agent']}]:\n{result['content']}\n\n"
        
        return synthesis
    
    def _calculate_consensus(self, agent_results: List[Dict]) -> float:
        """Calculate consensus score"""
        
        if len(agent_results) <= 1:
            return 1.0
        
        # Simple token overlap calculation
        contents = [r['content'].lower().split() for r in agent_results]
        
        total_similarity = 0
        comparisons = 0
        
        for i in range(len(contents)):
            for j in range(i + 1, len(contents)):
                set1, set2 = set(contents[i]), set(contents[j])
                if len(set1) + len(set2) > 0:
                    similarity = len(set1 & set2) / len(set1 | set2)
                    total_similarity += similarity
                    comparisons += 1
        
        return total_similarity / comparisons if comparisons > 0 else 1.0
    
    def _semantic_match(self, role: str, query: str) -> bool:
        """Check if role semantically matches query"""
        
        query_lower = query.lower()
        
        matches = {
            'researcher': ['research', 'investigate', 'explore', 'find'],
            'analyst': ['analyze', 'decompose', 'examine', 'study'],
            'critic': ['review', 'critique', 'validate', 'check'],
            'architect': ['design', 'build', 'architect', 'structure'],
            'synthesizer': ['combine', 'integrate', 'synthesize', 'merge'],
            'coder': ['code', 'implement', 'program', 'develop']
        }
        
        if role in matches:
            return any(keyword in query_lower for keyword in matches[role])
        
        return True  # Default to include


async def main():
    """Example usage"""
    
    # Initialize orchestrator
    orch = DeterministicOrchestrator()
    
    # Complete orchestration
    result = await orch.orchestrate(
        query="Design and analyze a distributed caching system",
        constraints={
            'max_agents': 5,
            'timeout': 120,
            'strategy': 'consensus'
        }
    )
    
    print(f"\nExecution complete!")
    print(f"Strategy: {result.strategy_used}")
    print(f"Agents used: {len(result.agent_results)}")
    print(f"Consensus: {result.consensus_score:.2f}")
    print(f"Total tokens: {result.total_tokens}")
    print(f"Execution time: {result.execution_time:.1f}s")
    print(f"\nFinal result:\n{result.final_result}")


if __name__ == "__main__":
    asyncio.run(main())
