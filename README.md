# Messenger 3D WebGL Island Adventure

Live Production Deployment: [https://ofppt-messanger.vercel.app](https://ofppt-messanger.vercel.app)

---

## Project Overview

Messenger is an interactive 3D WebGL spherical-world exploration and delivery adventure. The project was recorded directly from interactive sessions using a browser named **Gravity browser** and re-created using **Google AI Studio (Gemini 4 Hydrogen)**.

The initial baseline was established from session recordings into pure, executable code in approximately 10 minutes. An additional 30 minutes was dedicated to engineering and integrating custom vehicle systems, including complete bicycle drivetrain kinematics, aerodynamic hang glider flight dynamics, interactive ocean watercraft, and an unblocked flyable saucer.

Original AI Studio Project: [https://ofppt-messanger.ai.studio/](https://ofppt-messanger.ai.studio/)

Latest Updated Deployment: [https://ofppt-messanger.vercel.app](https://ofppt-messanger.vercel.app)

---

## Visual Showcase

### Primary Gameplay and Vehicle Systems
![Messenger Island Overview](docs/images/screenshot-1.png)

### Exploration and Environmental Traversal
![World Exploration](docs/images/screenshot-2.png)

### Terrain and Vehicle Mechanics
![Vehicle Kinematics](docs/images/screenshot-3.png)

---

## Technical Features

### Kinematic Bicycle System
- Full dual-wheel Ackermann steering physics with dynamic banking and hill pitch.
- Surface-relative elevation tracking with auto-step curb and riverbank climbing algorithms (up to 0.75m vertical threshold).
- Distance-proportional crank, pedal, and wheel rotation synchronization.

### Hang Glider Aerodynamics
- High-altitude aerial glide physics with roll banking and smooth velocity dampening.
- Seamless deployment from aerial free-fall and automatic landing stowing upon ground contact.
- Non-disruptive landing state persistence to preserve world bicycle placement.

### Flyable Saucer and Watercraft
- Extracted flyable saucer with 3D Jacobi eigensolver rotational symmetry and full radial flight controls.
- Buoyant sea boat navigation along coastal waters.
- Unblocked world geometry removing legacy perimeter boundary constraints.

### Spherical World Collision Engine
- BVH (Bounding Volume Hierarchy) accelerated collision detection on a curved planetary surface.
- Corrected terrain collision topology around mountain peaks and launch zones.
- Hybrid touch and keyboard/mouse controls supporting desktop and mobile browsers.

---

## Controls

### Desktop
- Movement: W, A, S, D / Arrow Keys
- Camera: Mouse drag / Mouse look (pointer lock)
- Jump / Glider Deploy: Spacebar
- Mount / Dismount Vehicle: E
- Sprint: Shift

### Mobile / Touch Devices
- Left On-Screen Joystick: Directional steering and throttle
- Action Buttons: Interact (Mount/Dismount), Jump / Deploy Glider, Sprint toggle
- Touch Swipe: Camera rotation and perspective adjustment

---

## Getting Started

### Prerequisites
- Node.js 20.x or higher
- npm 10.x or higher

### Installation
```bash
git clone https://github.com/elmehdi-khalda/ofppt-messanger.git
cd ofppt-messanger
npm install
```

### Development Server
```bash
npm run dev
```

### Production Build
```bash
npm run build
```

The compiled static assets will be output to the `dist/` directory, ready for production hosting.

---

## License

This project is licensed under the Apache 2.0 License.
