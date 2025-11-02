#!/usr/bin/env python3
"""
Composer Module - Deterministic swarm composition from query and constraints
"""

import json
import logging
from typing import Dict, List, Optional, Any, Tuple, Set
from dataclasses import dataclass
from enum import Enum

from constraints import AgentRegistry, ConfigurationSchema, ConstraintViolation
from discovery import LMStudioState

logger = logging.getLogger(__name__)


class ExecutionStrategy(Enum):
    """Available execution strategies"""
    PARALLEL = "parallel"
    SEQUENTIAL = "sequential"
    PIPELINE = "pipeline"
    CONSENSUS = "consensus"
    HIERARCHICAL = "hierarchical"
    THERMODYNAMIC = "thermodynamic"
    SEMANTIC = "semantic"
    COMBINATORIAL = "combinatorial"


@dataclass
class QueryAnalysis:
    """Analysis of user query"""
    complexity: str  # low, medium, high
    domains: List[str]
    capabilities: Set[str]
    estimated_tokens: int
    suggested_agents: int
    keywords: List[str]


@dataclass
class SwarmConfiguration:
    """Complete swarm configuration"""
    agents: List[Dict]
    strategy: ExecutionStrategy
    parameters: Dict[str, Any]
    timeout: int
    metadata: Dict[str, Any]
    
    def to_dict(self) -> Dict:
        return {
            'agents': self.agents,
            'strategy': self.strategy.value,
            'parameters': self.parameters,
            'timeout': self.timeout,
            'metadata': self.metadata
        }
    
    def validate(self, schema: ConfigurationSchema) -> Tuple[bool, List[str]]:
        """Validate configuration against schema"""
        return schema.validate(self.to_dict())


class CombinatorialComposer:
    """Compose deterministic swarm configurations"""
    
    def __init__(
        self,
        agent_registry: AgentRegistry,
        discovered_state: Optional[LMStudioState] = None
    ):
        self.agent_registry = agent_registry
        self.discovered_state = discovered_state
        self.strategy_constraints = self._initialize_strategy_constraints()
    
    def _initialize_strategy_constraints(self) -> Dict:
        """Initialize strategy-specific constraints"""
        return {
            ExecutionStrategy.PARALLEL: {
                'min_agents': 1, 'max_agents': 20,
                'timeout': 60, 'params': {'batch_size': 10}
            },
            ExecutionStrategy.SEQUENTIAL: {
                'min_agents': 1, 'max_agents': 10,
                'timeout': 120, 'params': {'pass_context': True}
            },
            ExecutionStrategy.PIPELINE: {
                'min_agents': 2, 'max_agents': 8,
                'timeout': 90, 'params': {'stream': True}
            },
            ExecutionStrategy.CONSENSUS: {
                'min_agents': 3, 'max_agents': 15,
                'timeout': 150, 'params': {'threshold': 0.8, 'rounds': 2}
            },
            ExecutionStrategy.HIERARCHICAL: {
                'min_agents': 2, 'max_agents': 12,
                'timeout': 120, 'params': {'coordinator_role': 'architect'}
            },
            ExecutionStrategy.THERMODYNAMIC: {
                'min_agents': 2, 'max_agents': 20,
                'timeout': 180, 'params': {'energy_threshold': 0.5}
            },
            ExecutionStrategy.SEMANTIC: {
                'min_agents': 1, 'max_agents': 10,
                'timeout': 120, 'params': {'embedding_dim': 768, 'threshold': 0.7}
            },
            ExecutionStrategy.COMBINATORIAL: {
                'min_agents': 2, 'max_agents': 16,
                'timeout': 240, 'params': {'combinations': 'pairwise'}
            }
        }
    
    def compose_swarm(
        self,
        query: str,
        constraints: Optional[Dict[str, Any]] = None
    ) -> SwarmConfiguration:
        """Compose optimal swarm for query"""
        
        # Analyze query
        analysis = self.analyze_query(query)
        logger.info(f"Query analysis: complexity={analysis.complexity}, domains={analysis.domains}")
        
        # Get available models
        available_models = self._get_available_models()
        if not available_models:
            raise RuntimeError("No models available")
        
        # Select roles based on analysis
        roles = self.select_roles(analysis)
        
        # Apply constraints to role selection
        if constraints and 'max_agents' in constraints:
            max_agents = constraints['max_agents']
            if len(roles) > max_agents:
                roles = self._prioritize_roles(roles, analysis)[:max_agents]
        
        # Assign models to roles
        agents = self.assign_models(roles, available_models)
        
        # Select strategy
        strategy = self.select_strategy(analysis, len(agents))
        
        # Apply strategy constraints
        strategy_config = self.strategy_constraints[strategy]
        
        # Validate agent count for strategy
        if not (strategy_config['min_agents'] <= len(agents) <= strategy_config['max_agents']):
            # Adjust strategy if needed
            strategy = self._find_compatible_strategy(len(agents))
            strategy_config = self.strategy_constraints[strategy]
        
        # Build configuration
        config = SwarmConfiguration(
            agents=agents,
            strategy=strategy,
            parameters=strategy_config['params'].copy(),
            timeout=strategy_config['timeout'],
            metadata={
                'query': query,
                'analysis': {
                    'complexity': analysis.complexity,
                    'domains': analysis.domains,
                    'capabilities': list(analysis.capabilities)
                }
            }
        )
        
        # Apply user constraints
        if constraints:
            config = self._apply_constraints(config, constraints)
        
        return config
    
    def analyze_query(self, query: str) -> QueryAnalysis:
        """Analyze query to determine requirements"""
        
        query_lower = query.lower()
        words = query_lower.split()
        
        # Extract keywords
        keywords = []
        capability_keywords = {
            'search': ['research', 'investigate', 'explore', 'find', 'discover'],
            'analyze': ['analyze', 'decompose', 'examine', 'study', 'evaluate'],
            'validate': ['review', 'critique', 'verify', 'check', 'validate'],
            'design': ['design', 'architect', 'build', 'create', 'construct'],
            'integrate': ['combine', 'synthesize', 'merge', 'integrate', 'unify'],
            'code': ['implement', 'code', 'program', 'develop', 'script']
        }
        
        capabilities = set()
        for capability, triggers in capability_keywords.items():
            for trigger in triggers:
                if trigger in query_lower:
                    capabilities.add(capability)
                    keywords.append(trigger)
        
        # Identify domains
        domains = []
        domain_keywords = {
            'technical': ['system', 'architecture', 'database', 'api', 'server'],
            'research': ['research', 'study', 'paper', 'literature', 'analysis'],
            'creative': ['design', 'create', 'innovative', 'novel', 'unique'],
            'analytical': ['analyze', 'data', 'metrics', 'statistics', 'quantify'],
            'implementation': ['build', 'implement', 'deploy', 'code', 'develop']
        }
        
        for domain, triggers in domain_keywords.items():
            for trigger in triggers:
                if trigger in query_lower:
                    domains.append(domain)
                    break
        
        # Estimate complexity
        estimated_tokens = len(words) * 10  # Rough estimate
        
        if len(query) > 500 or len(domains) > 3 or estimated_tokens > 2000:
            complexity = 'high'
            suggested_agents = 4
        elif len(query) < 100 and len(domains) <= 1:
            complexity = 'low'
            suggested_agents = 2
        else:
            complexity = 'medium'
            suggested_agents = 3
        
        # Adjust suggested agents based on capabilities
        if len(capabilities) > 3:
            suggested_agents += 1
        
        return QueryAnalysis(
            complexity=complexity,
            domains=domains if domains else ['general'],
            capabilities=capabilities if capabilities else {'analyze'},
            estimated_tokens=estimated_tokens,
            suggested_agents=min(suggested_agents, 10),
            keywords=keywords
        )
    
    def select_roles(self, analysis: QueryAnalysis) -> List[str]:
        """Select optimal roles for the analysis"""
        
        roles = []
        
        # Map capabilities to roles
        capability_roles = {
            'search': 'researcher',
            'analyze': 'analyst',
            'validate': 'critic',
            'design': 'architect',
            'integrate': 'synthesizer',
            'code': 'coder'
        }
        
        # Add roles for detected capabilities
        for capability in analysis.capabilities:
            if capability in capability_roles:
                role = capability_roles[capability]
                if role not in roles:
                    roles.append(role)
        
        # Ensure minimum roles based on complexity
        if analysis.complexity == 'high':
            # Add essential roles for complex tasks
            essential = ['researcher', 'analyst', 'critic', 'synthesizer']
            for role in essential:
                if role not in roles and len(roles) < analysis.suggested_agents:
                    roles.append(role)
        elif analysis.complexity == 'medium':
            # Add complementary roles
            if 'researcher' not in roles and len(roles) < analysis.suggested_agents:
                roles.append('researcher')
            if 'synthesizer' not in roles and len(roles) < analysis.suggested_agents:
                roles.append('synthesizer')
        
        # Default fallback
        if not roles:
            roles = ['researcher', 'analyst']
        
        # Add synthesizer if multiple domains
        if len(analysis.domains) > 1 and 'synthesizer' not in roles:
            roles.append('synthesizer')
        
        return roles
    
    def _prioritize_roles(self, roles: List[str], analysis: QueryAnalysis) -> List[str]:
        """Prioritize roles based on analysis"""
        
        # Priority order based on capabilities
        priority_order = []
        
        # Add roles that match capabilities first
        capability_roles = {
            'search': 'researcher',
            'analyze': 'analyst',
            'validate': 'critic',
            'design': 'architect',
            'integrate': 'synthesizer',
            'code': 'coder'
        }
        
        for capability in analysis.capabilities:
            if capability in capability_roles:
                role = capability_roles[capability]
                if role in roles and role not in priority_order:
                    priority_order.append(role)
        
        # Add remaining roles
        for role in roles:
            if role not in priority_order:
                priority_order.append(role)
        
        return priority_order
    
    def assign_models(self, roles: List[str], available_models: List[str]) -> List[Dict]:
        """Assign optimal models to roles"""
        
        agents = []
        used_models = set()
        
        for role in roles:
            template = self.agent_registry.get_template(role)
            
            # Find best available model
            model = None
            
            # Try preferred models first
            for preferred in template.preferred_models:
                if preferred in available_models and preferred not in used_models:
                    model = preferred
                    break
            
            # Fallback to any available model
            if not model:
                for available in available_models:
                    if available not in used_models:
                        model = available
                        break
            
            # Last resort - reuse a model
            if not model and available_models:
                model = available_models[0]
            
            if model:
                agent_config = self.agent_registry.create_agent(
                    role=role,
                    model=model,
                    discovered_models=available_models
                )
                agents.append(agent_config)
                used_models.add(model)
            else:
                logger.warning(f"Could not assign model to role {role}")
        
        return agents
    
    def select_strategy(self, analysis: QueryAnalysis, agent_count: int) -> ExecutionStrategy:
        """Select optimal strategy based on analysis"""
        
        # Single agent - always parallel
        if agent_count == 1:
            return ExecutionStrategy.PARALLEL
        
        # Low complexity - parallel for speed
        if analysis.complexity == 'low':
            return ExecutionStrategy.PARALLEL
        
        # High complexity with enough agents - consensus
        if analysis.complexity == 'high' and agent_count >= 3:
            return ExecutionStrategy.CONSENSUS
        
        # Multiple domains - pipeline or hierarchical
        if len(analysis.domains) > 1:
            if 'implementation' in analysis.domains:
                return ExecutionStrategy.PIPELINE
            elif agent_count >= 2:
                return ExecutionStrategy.HIERARCHICAL
        
        # Research tasks - semantic
        if 'research' in analysis.domains:
            return ExecutionStrategy.SEMANTIC
        
        # Technical tasks - hierarchical
        if 'technical' in analysis.domains and agent_count >= 2:
            return ExecutionStrategy.HIERARCHICAL
        
        # Default based on agent count
        if agent_count >= 3:
            return ExecutionStrategy.CONSENSUS
        elif agent_count == 2:
            return ExecutionStrategy.PIPELINE
        else:
            return ExecutionStrategy.PARALLEL
    
    def _find_compatible_strategy(self, agent_count: int) -> ExecutionStrategy:
        """Find a strategy compatible with agent count"""
        
        for strategy, config in self.strategy_constraints.items():
            if config['min_agents'] <= agent_count <= config['max_agents']:
                return strategy
        
        # Fallback to parallel which has most flexible constraints
        return ExecutionStrategy.PARALLEL
    
    def _apply_constraints(
        self,
        config: SwarmConfiguration,
        constraints: Dict[str, Any]
    ) -> SwarmConfiguration:
        """Apply user constraints to configuration"""
        
        # Apply timeout constraint
        if 'timeout' in constraints:
            config.timeout = min(config.timeout, constraints['timeout'])
        
        # Apply strategy constraint
        if 'strategy' in constraints:
            try:
                requested_strategy = ExecutionStrategy(constraints['strategy'])
                strategy_config = self.strategy_constraints[requested_strategy]
                
                # Check if compatible with agent count
                if (strategy_config['min_agents'] <= len(config.agents) <= 
                    strategy_config['max_agents']):
                    config.strategy = requested_strategy
                    config.parameters = strategy_config['params'].copy()
            except (ValueError, KeyError):
                logger.warning(f"Invalid strategy constraint: {constraints['strategy']}")
        
        # Apply parameter overrides
        if 'parameters' in constraints:
            config.parameters.update(constraints['parameters'])
        
        return config
    
    def _get_available_models(self) -> List[str]:
        """Get available models from discovered state"""
        
        if self.discovered_state:
            return self.discovered_state.models
        
        # Return empty if no discovery
        return []
    
    def create_for_concept(self, concept: str) -> Dict:
        """Create agent configuration for a specific concept"""
        
        # Simple concept-to-role mapping
        concept_lower = concept.lower()
        
        if any(word in concept_lower for word in ['research', 'explore', 'investigate']):
            role = 'researcher'
        elif any(word in concept_lower for word in ['analyze', 'decompose', 'examine']):
            role = 'analyst'
        elif any(word in concept_lower for word in ['design', 'architect', 'build']):
            role = 'architect'
        elif any(word in concept_lower for word in ['review', 'critique', 'validate']):
            role = 'critic'
        elif any(word in concept_lower for word in ['code', 'implement', 'program']):
            role = 'coder'
        else:
            role = 'synthesizer'
        
        models = self._get_available_models()
        return self.agent_registry.create_agent(
            role=role,
            model=models[0] if models else 'default',
            discovered_models=models
        )


def compose_from_query(query: str, state: Optional[LMStudioState] = None) -> Dict:
    """Convenience function to compose swarm from query"""
    
    registry = AgentRegistry()
    composer = CombinatorialComposer(registry, state)
    
    config = composer.compose_swarm(query)
    return config.to_dict()


if __name__ == "__main__":
    # Test composition
    registry = AgentRegistry()
    composer = CombinatorialComposer(registry)
    
    queries = [
        "Research quantum computing applications",
        "Design and implement a caching system with Redis",
        "Analyze the performance metrics of our database",
        "Create a comprehensive report on AI trends"
    ]
    
    for query in queries:
        print(f"\nQuery: {query}")
        config = composer.compose_swarm(query)
        print(f"Strategy: {config.strategy.value}")
        print(f"Agents: {[a['role'] for a in config.agents]}")
        print(f"Timeout: {config.timeout}s")
