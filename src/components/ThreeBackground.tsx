import { useEffect, useRef } from "react";
import * as THREE from "three";

export default function ThreeBackground() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    // Create scene, camera, renderer
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, width / height, 0.1, 1000);
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const group = new THREE.Group();
    scene.add(group);

    // 1. Central AI Core (Multi-layered Geometric Crystal)
    const coreGeom = new THREE.IcosahedronGeometry(1.6, 2);
    const coreMat = new THREE.MeshPhongMaterial({
      color: 0x10b981, // Elegant Emerald
      wireframe: true,
      transparent: true,
      opacity: 0.7,
      emissive: 0x10b981,
      emissiveIntensity: 0.6,
    });
    const core = new THREE.Mesh(coreGeom, coreMat);
    group.add(core);

    // 2. Inner Pulsing Core
    const innerGeom = new THREE.SphereGeometry(0.9, 32, 32);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x34d399, // Cyber Emerald Light
      transparent: true,
      opacity: 0.4,
    });
    const innerPulse = new THREE.Mesh(innerGeom, innerMat);
    group.add(innerPulse);

    // 3. Holographic Light Rings
    const ringGeom = new THREE.TorusGeometry(2.8, 0.015, 16, 100);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.25,
    });
    const rings: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(ringGeom, ringMat);
      ring.rotation.x = Math.random() * Math.PI;
      ring.rotation.y = Math.random() * Math.PI;
      group.add(ring);
      rings.push(ring);
    }

    // 4. Particle Galaxy (Career Nodes)
    const particlesCount = 1200;
    const positions = new Float32Array(particlesCount * 3);
    for (let i = 0; i < particlesCount * 3; i++) {
      positions[i] = (Math.random() - 0.5) * 18;
    }
    const particleGeom = new THREE.BufferGeometry();
    particleGeom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.015,
      transparent: true,
      opacity: 0.5,
    });
    const galaxy = new THREE.Points(particleGeom, particleMat);
    group.add(galaxy);

    // 5. Floating Career Nodes (Skill Constellation)
    const nodeGeom = new THREE.SphereGeometry(0.06, 16, 16);
    const nodeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x34d399,
      emissiveIntensity: 1.5,
    });
    const nodes: THREE.Mesh[] = [];
    for (let i = 0; i < 60; i++) {
      const node = new THREE.Mesh(nodeGeom, nodeMat);
      const angle = Math.random() * Math.PI * 2;
      const radius = 4 + Math.random() * 4;
      node.position.set(
        Math.cos(angle) * radius,
        (Math.random() - 0.5) * 6,
        Math.sin(angle) * radius
      );
      group.add(node);
      nodes.push(node);
    }

    // 6. Animated Connections (Lines)
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.15,
    });
    const lines: THREE.Line[] = [];
    for (let i = 0; i < 15; i++) {
      const nodeA = nodes[Math.floor(Math.random() * nodes.length)];
      const nodeB = nodes[Math.floor(Math.random() * nodes.length)];
      if (nodeA && nodeB && nodeA !== nodeB) {
        const points = [nodeA.position, nodeB.position];
        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        const line = new THREE.Line(geometry, lineMat);
        group.add(line);
        lines.push(line);
      }
    }

    // Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
    scene.add(ambientLight);

    const pointLight = new THREE.PointLight(0x10b981, 2.5, 25);
    pointLight.position.set(5, 5, 5);
    scene.add(pointLight);

    camera.position.z = 8;

    let mouseX = 0;
    let mouseY = 0;

    const handleMouseMove = (e: MouseEvent) => {
      mouseX = (e.clientX / window.innerWidth - 0.5) * 2;
      mouseY = (e.clientY / window.innerHeight - 0.5) * 2;
    };

    window.addEventListener("mousemove", handleMouseMove);

    let animationFrameId: number;

    const animate = () => {
      const time = Date.now() * 0.0004;

      // Rotate crystal core
      core.rotation.y += 0.004;
      core.rotation.x += 0.002;

      // Inner pulse scaling
      const pulse = 1 + Math.sin(time * 5) * 0.04;
      innerPulse.scale.set(pulse, pulse, pulse);

      // Rotate light rings
      rings.forEach((ring, i) => {
        ring.rotation.z += 0.001 * (i + 1);
        ring.rotation.y += 0.0005 * (i + 1);
      });

      // Gently bob floating nodes
      nodes.forEach((node, i) => {
        node.position.y += Math.sin(time * 2 + i) * 0.003;
      });

      // Slowly spin the entire galaxy
      galaxy.rotation.y += 0.0003;

      // Smooth mouse parallax interpolation
      group.rotation.y += (mouseX * 0.15 - group.rotation.y) * 0.05;
      group.rotation.x += (mouseY * 0.15 - group.rotation.x) * 0.05;

      renderer.render(scene, camera);
      animationFrameId = requestAnimationFrame(animate);
    };

    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // Clean up on unmount
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      resizeObserver.disconnect();
      cancelAnimationFrame(animationFrameId);

      // Recursive material and geometry disposal
      coreGeom.dispose();
      coreMat.dispose();
      innerGeom.dispose();
      innerMat.dispose();
      ringGeom.dispose();
      ringMat.dispose();
      particleGeom.dispose();
      particleMat.dispose();
      nodeGeom.dispose();
      nodeMat.dispose();
      lineMat.dispose();

      lines.forEach((line) => {
        line.geometry.dispose();
      });

      scene.remove(group);
      scene.remove(ambientLight);
      scene.remove(pointLight);
      renderer.dispose();

      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 w-full h-full bg-transparent overflow-hidden pointer-events-none"
    />
  );
}
