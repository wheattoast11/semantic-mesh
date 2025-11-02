#!/usr/bin/env python3
"""
Discovery Module - Introspect LMStudio state before any configuration
"""

import asyncio
import aiohttp
import json
import logging
from typing import Dict, List, Optional, Any
from dataclasses import dataclass, asdict

logger = logging.getLogger(__name__)


@dataclass
class LMStudioState:
    """Discovered state of LMStudio instance"""
    endpoint: str
    models: List[str]
    capabilities: Dict[str, bool]
    constraints: Dict[str, Any]
    metadata: Dict[str, Any]
    
    def to_dict(self) -> Dict:
        return asdict(self)
    
    def has_model(self, model_id: str) -> bool:
        """Check if model is available"""
        return model_id in self.models
    
    def supports(self, capability: str) -> bool:
        """Check if capability is supported"""
        return self.capabilities.get(capability, False)


class LMStudioDiscovery:
    """Discover and introspect LMStudio instance"""
    
    def __init__(self, ports: List[int] = None):
        self.ports = ports or [1234, 8080, 5000, 3000]
        self.state: Optional[LMStudioState] = None
        self.session: Optional[aiohttp.ClientSession] = None
        
    async def __aenter__(self):
        self.session = aiohttp.ClientSession()
        return self
        
    async def __aexit__(self, exc_type, exc_val, exc_tb):
        if self.session:
            await self.session.close()
            
    async def introspect(self, force_refresh: bool = False) -> LMStudioState:
        """Introspect LMStudio instance and return current state"""
        if self.state and not force_refresh:
            return self.state
            
        if not self.session:
            self.session = aiohttp.ClientSession()
            
        # Discover endpoint
        endpoint = await self._discover_endpoint()
        if not endpoint:
            raise ConnectionError("No LMStudio instance found")
            
        # Get models
        models = await self._get_models(endpoint)
        
        # Detect capabilities
        capabilities = await self._detect_capabilities(endpoint)
        
        # Determine constraints
        constraints = await self._determine_constraints(endpoint, models)
        
        # Get metadata
        metadata = await self._get_metadata(endpoint)
        
        self.state = LMStudioState(
            endpoint=endpoint,
            models=models,
            capabilities=capabilities,
            constraints=constraints,
            metadata=metadata
        )
        
        logger.info(f"Discovered LMStudio at {endpoint} with {len(models)} models")
        return self.state
    
    async def _discover_endpoint(self) -> Optional[str]:
        """Discover LMStudio endpoint"""
        for port in self.ports:
            url = f"http://localhost:{port}/v1"
            
            try:
                async with self.session.get(
                    f"{url}/models",
                    timeout=aiohttp.ClientTimeout(total=2)
                ) as response:
                    if response.status == 200:
                        logger.info(f"Found LMStudio at {url}")
                        return url
            except Exception as e:
                logger.debug(f"Port {port} failed: {e}")
                continue
                
        return None
    
    async def _get_models(self, endpoint: str) -> List[str]:
        """Get available models"""
        try:
            async with self.session.get(f"{endpoint}/models") as response:
                if response.status == 200:
                    data = await response.json()
                    models = [model["id"] for model in data.get("data", [])]
                    return models
        except Exception as e:
            logger.error(f"Failed to get models: {e}")
            
        return []
    
    async def _detect_capabilities(self, endpoint: str) -> Dict[str, bool]:
        """Detect supported capabilities"""
        capabilities = {
            "chat": False,
            "completions": False,
            "embeddings": False,
            "tools": False,
            "streaming": False,
            "logprobs": False
        }
        
        # Test chat completions
        try:
            test_payload = {
                "model": "test",
                "messages": [{"role": "user", "content": "test"}],
                "max_tokens": 1
            }
            
            async with self.session.post(
                f"{endpoint}/chat/completions",
                json=test_payload,
                timeout=aiohttp.ClientTimeout(total=5)
            ) as response:
                if response.status in [200, 400, 404]:  # Any response means endpoint exists
                    capabilities["chat"] = True
                    capabilities["completions"] = True
                    
                    # Check if streaming is mentioned in response
                    try:
                        data = await response.json()
                        if "stream" in str(data):
                            capabilities["streaming"] = True
                    except:
                        pass
        except:
            pass
            
        # Test embeddings
        try:
            async with self.session.post(
                f"{endpoint}/embeddings",
                json={"model": "test", "input": "test"},
                timeout=aiohttp.ClientTimeout(total=2)
            ) as response:
                if response.status in [200, 400, 404]:
                    capabilities["embeddings"] = True
        except:
            pass
            
        # Check for tool support (function calling)
        if capabilities["chat"]:
            try:
                test_payload = {
                    "model": "test",
                    "messages": [{"role": "user", "content": "test"}],
                    "tools": [{"type": "function", "function": {"name": "test"}}],
                    "max_tokens": 1
                }
                
                async with self.session.post(
                    f"{endpoint}/chat/completions",
                    json=test_payload,
                    timeout=aiohttp.ClientTimeout(total=2)
                ) as response:
                    if response.status in [200, 400]:
                        data = await response.json()
                        # If error doesn't mention tools being unsupported
                        if "tools" not in str(data).lower() or "support" not in str(data).lower():
                            capabilities["tools"] = True
            except:
                pass
                
        return capabilities
    
    async def _determine_constraints(self, endpoint: str, models: List[str]) -> Dict[str, Any]:
        """Determine operational constraints"""
        constraints = {
            "max_context": 4096,  # Conservative default
            "max_parallel": 1,
            "max_tokens_per_request": 2048,
            "timeout_seconds": 60,
            "rate_limit": None
        }
        
        # Estimate context window based on model names
        for model in models:
            model_lower = model.lower()
            
            # Look for context indicators in model name
            if "128k" in model_lower or "131k" in model_lower:
                constraints["max_context"] = max(constraints["max_context"], 131072)
            elif "100k" in model_lower:
                constraints["max_context"] = max(constraints["max_context"], 100000)
            elif "32k" in model_lower:
                constraints["max_context"] = max(constraints["max_context"], 32768)
            elif "16k" in model_lower:
                constraints["max_context"] = max(constraints["max_context"], 16384)
            elif "8k" in model_lower:
                constraints["max_context"] = max(constraints["max_context"], 8192)
                
            # Estimate based on model size
            if "70b" in model_lower or "72b" in model_lower:
                constraints["max_context"] = max(constraints["max_context"], 32768)
            elif "30b" in model_lower or "32b" in model_lower or "34b" in model_lower:
                constraints["max_context"] = max(constraints["max_context"], 16384)
                
        # Test parallel execution capability
        if len(models) > 0:
            test_model = models[0]
            tasks = []
            
            for i in range(3):
                task = self._test_parallel_request(endpoint, test_model, i)
                tasks.append(task)
                
            results = await asyncio.gather(*tasks, return_exceptions=True)
            successful = sum(1 for r in results if not isinstance(r, Exception))
            
            if successful >= 2:
                constraints["max_parallel"] = min(10, successful * 3)
            else:
                constraints["max_parallel"] = 1
                
        return constraints
    
    async def _test_parallel_request(self, endpoint: str, model: str, index: int) -> bool:
        """Test a single parallel request"""
        try:
            payload = {
                "model": model,
                "messages": [{"role": "user", "content": f"test {index}"}],
                "max_tokens": 1,
                "temperature": 0
            }
            
            async with self.session.post(
                f"{endpoint}/chat/completions",
                json=payload,
                timeout=aiohttp.ClientTimeout(total=5)
            ) as response:
                return response.status == 200
        except:
            return False
    
    async def _get_metadata(self, endpoint: str) -> Dict[str, Any]:
        """Get additional metadata about the instance"""
        metadata = {
            "version": "unknown",
            "platform": "unknown",
            "gpu_info": None
        }
        
        # Try to get version info
        try:
            async with self.session.get(f"{endpoint}/version") as response:
                if response.status == 200:
                    data = await response.json()
                    metadata["version"] = data.get("version", "unknown")
        except:
            pass
            
        return metadata
    
    def validate_model_selection(self, model: str) -> bool:
        """Validate that a model is available"""
        if not self.state:
            raise RuntimeError("Discovery not performed yet")
        return self.state.has_model(model)
    
    def get_model_constraints(self, model: str) -> Dict[str, Any]:
        """Get constraints specific to a model"""
        if not self.state:
            raise RuntimeError("Discovery not performed yet")
            
        model_lower = model.lower()
        constraints = self.state.constraints.copy()
        
        # Adjust constraints based on model
        if "7b" in model_lower or "3b" in model_lower:
            constraints["max_tokens_per_request"] = 4096
        elif "70b" in model_lower or "72b" in model_lower:
            constraints["max_tokens_per_request"] = 2048
            
        return constraints
    
    async def health_check(self) -> bool:
        """Check if LMStudio is healthy"""
        if not self.state:
            return False
            
        try:
            async with aiohttp.ClientSession() as session:
                async with session.get(
                    f"{self.state.endpoint}/models",
                    timeout=aiohttp.ClientTimeout(total=2)
                ) as response:
                    return response.status == 200
        except:
            return False
    
    def to_config(self) -> Dict:
        """Export discovered state as configuration"""
        if not self.state:
            raise RuntimeError("Discovery not performed yet")
        return self.state.to_dict()


async def discover_and_save(output_file: str = "lmstudio_state.json"):
    """Discover LMStudio and save state to file"""
    async with LMStudioDiscovery() as discovery:
        state = await discovery.introspect()
        
        with open(output_file, 'w') as f:
            json.dump(state.to_dict(), f, indent=2)
            
        print(f"Discovered state saved to {output_file}")
        return state


if __name__ == "__main__":
    # Run discovery when executed directly
    asyncio.run(discover_and_save())
