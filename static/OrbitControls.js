// static/OrbitControls.js (compatible with three.js r150)
(function () {

class OrbitControls extends THREE.EventDispatcher {

	constructor( object, domElement ) {

		super();

		this.object = object;
		this.domElement = domElement;

		// API
		this.enabled = true;

		this.target = new THREE.Vector3();

		this.minDistance = 0;
		this.maxDistance = Infinity;

		this.minZoom = 0;
		this.maxZoom = Infinity;

		this.minPolarAngle = 0; // radians
		this.maxPolarAngle = Math.PI; // radians

		this.minAzimuthAngle = - Infinity; // radians
		this.maxAzimuthAngle = Infinity; // radians

		this.enableDamping = false;
		this.dampingFactor = 0.05;

		this.enableZoom = true;
		this.zoomSpeed = 1.0;

		this.enableRotate = true;
		this.rotateSpeed = 1.0;

		this.enablePan = true;
		this.panSpeed = 1.0;
		this.screenSpacePanning = true;
		this.keyPanSpeed = 7.0;	// pixels moved per arrow key push

		this.autoRotate = false;
		this.autoRotateSpeed = 2.0; // 30 seconds per 360 degrees

		this.enableKeys = true;
		this.keys = { LEFT: 37, UP: 38, RIGHT: 39, BOTTOM: 40 };

		this.mouseButtons = {
			LEFT: THREE.MOUSE.ROTATE,
			MIDDLE: THREE.MOUSE.DOLLY,
			RIGHT: THREE.MOUSE.PAN
		};

		this.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

		// internals
		const scope = this;

		const changeEvent = { type: 'change' };
		const startEvent = { type: 'start' };
		const endEvent = { type: 'end' };

		let STATE = {
			NONE: - 1,
			ROTATE: 0,
			DOLLY: 1,
			PAN: 2,
			TOUCH_ROTATE: 3,
			TOUCH_DOLLY_PAN: 4
		};

		let state = STATE.NONE;

		const EPS = 0.000001;

		const spherical = new THREE.Spherical();
		const sphericalDelta = new THREE.Spherical();

		let scale = 1;
		const panOffset = new THREE.Vector3();
		let zoomChanged = false;

		const rotateStart = new THREE.Vector2();
		const rotateEnd = new THREE.Vector2();
		const rotateDelta = new THREE.Vector2();

		const panStart = new THREE.Vector2();
		const panEnd = new THREE.Vector2();
		const panDelta = new THREE.Vector2();

		const dollyStart = new THREE.Vector2();
		const dollyEnd = new THREE.Vector2();
		const dollyDelta = new THREE.Vector2();

		function getPolarAngle() {
			return spherical.phi;
		}

		function getAzimuthalAngle() {
			return spherical.theta;
		}

		this.getPolarAngle = getPolarAngle;
		this.getAzimuthalAngle = getAzimuthalAngle;

		this.saveState = function () {
			// nothing for now
		};

		this.reset = function () {
			scope.target.set( 0, 110, 0 );
			scope.object.position.set( 0, 160, 380 );
			scope.update();
			state = STATE.NONE;
		};

		function handleMouseDownRotate( event ) {

			rotateStart.set( event.clientX, event.clientY );

		}

		function handleMouseDownDolly( event ) {

			dollyStart.set( event.clientX, event.clientY );

		}

		function handleMouseDownPan( event ) {

			panStart.set( event.clientX, event.clientY );

		}

		function handleMouseMoveRotate( event ) {

			rotateEnd.set( event.clientX, event.clientY );
			rotateDelta.subVectors( rotateEnd, rotateStart ).multiplyScalar( scope.rotateSpeed );
			rotateStart.copy( rotateEnd );

			sphericalDelta.theta -= rotateDelta.x * Math.PI / 180;
			sphericalDelta.phi -= rotateDelta.y * Math.PI / 180;

		}

		function handleMouseMoveDolly( event ) {

			dollyEnd.set( event.clientX, event.clientY );
			dollyDelta.subVectors( dollyEnd, dollyStart );
			if ( dollyDelta.y > 0 ) {
				dollyIn( getZoomScale() );
			} else if ( dollyDelta.y < 0 ) {
				dollyOut( getZoomScale() );
			}
			dollyStart.copy( dollyEnd );

		}

		function handleMouseMovePan( event ) {

			panEnd.set( event.clientX, event.clientY );
			panDelta.subVectors( panEnd, panStart ).multiplyScalar( scope.panSpeed );
			pan( panDelta.x, panDelta.y );
			panStart.copy( panEnd );

		}

		function dollyIn( dollyScale ) {
			scale /= dollyScale;
		}

		function dollyOut( dollyScale ) {
			scale *= dollyScale;
		}

		function getZoomScale() {
			return Math.pow( 0.95, scope.zoomSpeed );
		}

		function pan( deltaX, deltaY ) {
			const offset = new THREE.Vector3();
			const position = scope.object.position;
			offset.copy( position ).sub( scope.target );
			const targetDistance = offset.length();
			targetDistance *= Math.tan( ( scope.object.fov / 2 ) * Math.PI / 180.0 );
			panOffset.x += ( 2 * deltaX * targetDistance / scope.domElement.clientHeight );
			panOffset.y -= ( 2 * deltaY * targetDistance / scope.domElement.clientHeight );
		}

		this.update = function () {

			const offset = new THREE.Vector3();
			const quat = new THREE.Quaternion().setFromUnitVectors( scope.object.up, new THREE.Vector3( 0, 1, 0 ) );
			const quatInverse = quat.clone().invert();
			const lastPosition = new THREE.Vector3();
			const lastQuaternion = new THREE.Quaternion();

			return function update() {

				const position = scope.object.position;

				offset.copy( position ).sub( scope.target );
				offset.applyQuaternion( quat );

				spherical.setFromVector3( offset );

				if ( scope.autoRotate && state === STATE.NONE ) {
					rotateLeft( getAutoRotationAngle() );
				}

				spherical.theta += sphericalDelta.theta;
				spherical.phi += sphericalDelta.phi;
				spherical.theta = Math.max( scope.minAzimuthAngle, Math.min( scope.maxAzimuthAngle, spherical.theta ) );
				spherical.phi = Math.max( scope.minPolarAngle, Math.min( scope.maxPolarAngle, spherical.phi ) );

				spherical.makeSafe();
				spherical.radius *= scale;
				spherical.radius = Math.max( scope.minDistance, Math.min( scope.maxDistance, spherical.radius ) );

				scope.target.add( panOffset );

				offset.setFromSpherical( spherical );
				offset.applyQuaternion( quatInverse );
				position.copy( scope.target ).add( offset );
				scope.object.lookAt( scope.target );

				sphericalDelta.set( 0, 0, 0 );
				panOffset.set( 0, 0, 0 );
				scale = 1;

				if ( zoomChanged ||
					lastPosition.distanceToSquared( scope.object.position ) > EPS ||
					lastQuaternion.angleTo( scope.object.quaternion ) > EPS ) {

					scope.dispatchEvent( changeEvent );
					lastPosition.copy( scope.object.position );
					lastQuaternion.copy( scope.object.quaternion );
					zoomChanged = false;

					return true;
				}
				return false;
			};
		}();

		// event listeners
		function onMouseDown( event ) {

			if ( event.button === 0 ) {
				state = STATE.ROTATE;
				handleMouseDownRotate( event );
			} else if ( event.button === 1 ) {
				state = STATE.DOLLY;
				handleMouseDownDolly( event );
			} else if ( event.button === 2 ) {
				state = STATE.PAN;
				handleMouseDownPan( event );
			}

			if ( state !== STATE.NONE ) {
				event.preventDefault();
				scope.dispatchEvent( startEvent );
				document.addEventListener( 'mousemove', onMouseMove );
				document.addEventListener( 'mouseup', onMouseUp );
			}
		}

		function onMouseMove( event ) {
			if ( state === STATE.ROTATE ) {
				handleMouseMoveRotate( event );
			} else if ( state === STATE.DOLLY ) {
				handleMouseMoveDolly( event );
			} else if ( state === STATE.PAN ) {
				handleMouseMovePan( event );
			}
		}

		function onMouseUp() {
			document.removeEventListener( 'mousemove', onMouseMove );
			document.removeEventListener( 'mouseup', onMouseUp );
			scope.dispatchEvent( endEvent );
			state = STATE.NONE;
		}

		domElement.addEventListener( 'mousedown', onMouseDown );

	} // constructor end
}

THREE.OrbitControls = OrbitControls;

})();
