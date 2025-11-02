#!/usr/bin/env python3
"""
Constraints Module - Configuration validation and constraint enforcement
"""

import json
import yaml
from typing import Dict, List, Any, Callable, Tuple, Set, Optional
from dataclasses import dataclass, field
from enum import Enum
import logging

logger = logging.getLogger(__name__)


class ConstraintViolation(Exception):
    """Raised when a configuration violates constraints"""
    pass


class ConfigurationSchema:
    """Schema-driven configuration with validation"""
    
    def __init__(self):
        self.constraints: Dict[str, Callable] = {}
        self.validators: Dict[str, Callable] = {}
        self.defaults: Dict[str, Any] = {}
        self.required_fields: Set[str] = set()
        self.discovered_state: Dict[str, Any] = {}
        
    def add_constraint(self, path: str, constraint: Callable, description: str = ""):
        """Add a constraint for a configuration path"""
        self.constraints[path] = (constraint, description)
        
    def add_validator(self, path: str, validator: Callable):
        """Add a validator for a configuration path"""
        self.validators[path] = validator
        
    def set_default(self, path: str, value: Any):
        """Set default value for a configuration path"""
        self.defaults[path] = value
        
    def require(self, path: str):
        """Mark a field as required"""
        self.required_fields.add(path)
        
    def validate(self, config: Dict) -> Tuple[bool, List[str]]:
        """Validate configuration against schema"""
        errors = []
        
        # Check required fields
        for required in self.required_fields:
            if not self._path_exists(config, required):
                errors.append(f"Required field missing: {required}")
        
        # Check constraints
        def check_path(path: str, value: Any):
            if path in self.constraints:
                constraint, description = self.constraints[path]
                try:
                    if not constraint(value):
                        errors.append(f"Constraint violation at {path}: {value} - {description}")
                except Exception as e:
                    errors.append(f"Constraint check failed at {path}: {e}")
            
            if path in self.validators:
                try:
                    self.validators[path](value)
                except Exception as e:
                    errors.append(f"Validation failed at {path}: {e}")
        
        def traverse(obj: Any, path: str = ""):
            if isinstance(obj, dict):
                for key, value in obj.items():
                    new_path = f"{path}.{key}" if path else key
                    check_path(new_path, value)
                    traverse(value, new_path)
            elif isinstance(obj, list):
                # Check list constraints
                check_path(path, obj)
                for i, item in enumerate(obj):
                    traverse(item, f"{path}[{i}]")
        
        traverse(config)
        return len(errors) == 0, errors
    
    def _path_exists(self, config: Dict, path: str) -> bool:
        """Check if a path exists in configuration"""
        parts = path.split('.')
        current = config
        
        for part in parts:
            if isinstance(current, dict) and part in current:
                current = current[part]
            else:
                return False
        return True
    
    def apply_defaults(self, config: Dict) -> Dict:
        """Apply default values to configuration"""
        result = config.copy()
        
        for path, default in self.defaults.items():
            if not self._path_exists(result, path):
                parts = path.split('.')
                current = result
                
                for part in parts[:-1]:
                    if part not in current:
                        current[part] = {}
                    current = current[part]
                
                current[parts[-1]] = default
        
        return result
    
    def enforce_constraints(self, config: Dict) -> Dict:
        """Enforce constraints by modifying invalid values"""
        result = config.copy()
        
        def enforce_path(path: str, value: Any) -> Any:
            if path in self.constraints:
                constraint, _ = self.constraints[path]
                
                # Try to coerce value to satisfy constraint
                if "temperature" in path and isinstance(value, (int, float)):
                    # Clamp temperature to valid range
                    return max(0.0, min(1.0, value))
                elif "count" in path and isinstance(value, int):
                    # Clamp counts to valid range
                    if value < 1:
                        return 1
                    elif value > 20:
                        return 20
            
            return value
        
        def traverse_and_enforce(obj: Any, path: str = "") -> Any:
            if isinstance(obj, dict):
                result = {}
                for key, value in obj.items():
                    new_path = f"{path}.{key}" if path else key
                    result[key] = traverse_and_enforce(value, new_path)
                return result
            elif isinstance(obj, list):
                return [traverse_and_enforce(item, f"{path}[{i}]") 
                       for i, item in enumerate(obj)]
            else:
                return enforce_path(path, obj)
        
        return traverse_and_enforce(result)


@dataclass
class AgentTemplate:
    """Template for agent creation with constraints"""
    role: str
    temperature_range: Tuple[float, float]
    focus: str
    capabilities: Set[str]
    preferred_models: List[str]
    system_prompt: str
    max_tokens: int = 4096
    
    def validate(self, config: Dict) -> Tuple[bool, List[str]]:
        """Validate configuration against template"""
        errors = []
        
        # Check temperature
        temp = config.get('temperature', 0.7)
        if not (self.temperature_range[0] <= temp <= self.temperature_range[1]):
            errors.append(
                f"Temperature {temp} outside range {self.temperature_range} for {self.role}"
            )
        
        # Check model preference
        model = config.get('model')
        if model and self.preferred_models and model not in self.preferred_models:
            logger.warning(f"Model {model} not preferred for {self.role}")
        
        # Check max tokens
        max_tokens = config.get('max_tokens', self.max_tokens)
        if max_tokens > self.max_tokens * 2:
            errors.append(f"Max tokens {max_tokens} exceeds reasonable limit")
        
        return len(errors) == 0, errors
    
    def instantiate(self, model: str, **overrides) -> Dict:
        """Create configuration from template"""
        config = {
            'role': self.role,
            'model': model,
            'temperature': sum(self.temperature_range) / 2,  # Default to middle
            'system_prompt': self.system_prompt,
            'max_tokens': self.max_tokens,
            'capabilities': list(self.capabilities)
        }
        
        # Apply overrides with validation
        for key, value in overrides.items():
            if key == 'temperature':
                # Clamp to valid range
                value = max(self.temperature_range[0], 
                          min(self.temperature_range[1], value))
            config[key] = value
        
        return config


class AgentRegistry:
    """Registry of agent templates with validation"""
    
    def __init__(self, templates_file: Optional[str] = None):
        self.templates: Dict[str, AgentTemplate] = {}
        
        if templates_file:
            self.load_templates(templates_file)
        else:
            self._initialize_defaults()
    
    def _initialize_defaults(self):
        """Initialize default agent templates"""
        
        self.templates['researcher'] = AgentTemplate(
            role='researcher',
            temperature_range=(0.7, 0.9),
            focus='exploration',
            capabilities={'search', 'analyze', 'synthesize', 'discover'},
            preferred_models=[],  # Will be populated from discovery
            system_prompt="""You are a research specialist focused on comprehensive exploration.
Gather information from multiple perspectives and identify patterns.
Synthesize findings into actionable insights."""
        )
        
        self.templates['analyst'] = AgentTemplate(
            role='analyst',
            temperature_range=(0.3, 0.5),
            focus='decomposition',
            capabilities={'decompose', 'structure', 'categorize', 'quantify'},
            preferred_models=[],  # Will be populated from discovery
            system_prompt="""You are an analytical specialist focused on systematic analysis.
Decompose complex problems into components and identify relationships.
Provide structured, quantitative insights."""
        )
        
        self.templates['critic'] = AgentTemplate(
            role='critic',
            temperature_range=(0.2, 0.4),
            focus='validation',
            capabilities={'validate', 'challenge', 'verify', 'improve'},
            preferred_models=[],  # Will be populated from discovery
            system_prompt="""You are a critical reviewer focused on validation and improvement.
Challenge assumptions, identify weaknesses, and verify claims.
Provide specific, actionable feedback."""
        )
        
        self.templates['synthesizer'] = AgentTemplate(
            role='synthesizer',
            temperature_range=(0.3, 0.5),
            focus='integration',
            capabilities={'integrate', 'combine', 'summarize', 'unify'},
            preferred_models=[],  # Will be populated from discovery
            system_prompt="""You are a synthesis specialist focused on integration.
Combine diverse perspectives into coherent frameworks.
Create unified narratives that preserve nuance."""
        )
        
        self.templates['architect'] = AgentTemplate(
            role='architect',
            temperature_range=(0.5, 0.8),
            focus='design',
            capabilities={'design', 'structure', 'plan', 'optimize'},
            preferred_models=[],  # Will be populated from discovery
            system_prompt="""You are a system architect focused on optimal design.
Create scalable, maintainable architectures that balance constraints.
Design with both immediate and future needs in mind.""",
            max_tokens=8192
        )
        
        self.templates['coder'] = AgentTemplate(
            role='coder',
            temperature_range=(0.2, 0.4),
            focus='implementation',
            capabilities={'code', 'implement', 'debug', 'optimize'},
            preferred_models=[],  # Will be populated from discovery
            system_prompt="""You are a coding specialist focused on implementation.
Write clean, efficient, production-ready code with proper error handling.
Follow best practices and include comprehensive documentation.""",
            max_tokens=16384
        )
    
    def load_templates(self, templates_file: str):
        """Load templates from YAML file"""
        with open(templates_file, 'r') as f:
            data = yaml.safe_load(f)
            
        for role, config in data.get('templates', {}).items():
            self.templates[role] = AgentTemplate(
                role=role,
                temperature_range=tuple(config['temperature']),
                focus=config['focus'],
                capabilities=set(config['capabilities']),
                preferred_models=config['preferred_models'],
                system_prompt=config['system_prompt'],
                max_tokens=config.get('max_tokens', 4096)
            )
    
    def register_template(self, template: AgentTemplate):
        """Register a new agent template"""
        self.templates[template.role] = template
    
    def get_template(self, role: str) -> AgentTemplate:
        """Get template by role"""
        if role not in self.templates:
            raise ValueError(f"Unknown role: {role}. Available: {list(self.templates.keys())}")
        return self.templates[role]
    
    def list_roles(self) -> List[str]:
        """List available roles"""
        return list(self.templates.keys())
    
    def create_agent(
        self,
        role: str,
        model: str,
        discovered_models: Optional[List[str]] = None,
        **overrides
    ) -> Dict:
        """Create agent configuration with validation"""
        
        # Validate model is available
        if discovered_models and model not in discovered_models:
            # Try to find a suitable alternative
            template = self.get_template(role)
            for preferred in template.preferred_models:
                if preferred in discovered_models:
                    logger.warning(f"Model {model} not found, using {preferred}")
                    model = preferred
                    break
            else:
                if discovered_models:
                    model = discovered_models[0]
                    logger.warning(f"No preferred model found, using {model}")
        
        template = self.get_template(role)
        config = template.instantiate(model, **overrides)
        
        # Validate configuration
        valid, errors = template.validate(config)
        if not valid:
            raise ConstraintViolation(f"Invalid configuration: {errors}")
        
        return config
    
    def validate_team(self, team: List[Dict]) -> Tuple[bool, List[str]]:
        """Validate a team configuration"""
        errors = []
        
        # Check each agent
        for i, agent in enumerate(team):
            role = agent.get('role')
            if not role:
                errors.append(f"Agent {i} missing role")
                continue
            
            try:
                template = self.get_template(role)
                valid, agent_errors = template.validate(agent)
                if not valid:
                    errors.extend([f"Agent {i}: {e}" for e in agent_errors])
            except ValueError as e:
                errors.append(f"Agent {i}: {e}")
        
        # Check team composition
        roles = [a.get('role') for a in team if a.get('role')]
        
        # Ensure diversity for larger teams
        if len(team) > 3 and len(set(roles)) == 1:
            errors.append("Large teams should have diverse roles")
        
        return len(errors) == 0, errors


def create_default_schema() -> ConfigurationSchema:
    """Create default configuration schema with standard constraints"""
    schema = ConfigurationSchema()
    
    # Agent constraints
    schema.add_constraint('agents', lambda x: isinstance(x, list), "Must be a list")
    schema.add_constraint('agents', lambda x: 1 <= len(x) <= 20, "Between 1-20 agents")
    
    # Temperature constraints
    schema.add_constraint('temperature', lambda x: 0.0 <= x <= 1.0, "Between 0.0-1.0")
    
    # Strategy constraints
    valid_strategies = [
        'parallel', 'sequential', 'pipeline', 'consensus',
        'hierarchical', 'thermodynamic', 'semantic', 'combinatorial'
    ]
    schema.add_constraint('strategy', lambda x: x in valid_strategies, 
                         f"Must be one of {valid_strategies}")
    
    # Timeout constraints
    schema.add_constraint('timeout', lambda x: 1 <= x <= 600, "Between 1-600 seconds")
    
    # Required fields
    schema.require('agents')
    schema.require('strategy')
    
    # Defaults
    schema.set_default('timeout', 120)
    schema.set_default('max_retries', 3)
    schema.set_default('temperature', 0.7)
    
    return schema


if __name__ == "__main__":
    # Test constraint validation with DISCOVERED models only
    import asyncio
    
    async def test():
        # FIRST: Discover what's actually available
        from discovery import LMStudioDiscovery
        
        discovery = LMStudioDiscovery()
        async with discovery:
            state = await discovery.introspect()
        
        if not state.models:
            print("No models discovered. Please start LMStudio first.")
            return
        
        schema = create_default_schema()
        registry = AgentRegistry()
        
        # Use ONLY discovered models
        available_models = state.models
        print(f"Found models: {available_models}")
        
        # Create config with discovered models
        agents = []
        roles = ['researcher', 'analyst', 'critic']
        
        for i, role in enumerate(roles):
            if i < len(available_models):
                agents.append(registry.create_agent(role, available_models[i]))
        
        config = {
            'agents': agents,
            'strategy': 'consensus',
            'timeout': 150
        }
        
        # Validate
        valid, errors = schema.validate(config)
        print(f"Configuration valid: {valid}")
        if errors:
            for error in errors:
                print(f"  - {error}")
    
    asyncio.run(test())
