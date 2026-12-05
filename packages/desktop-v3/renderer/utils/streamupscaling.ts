import {useEffect, useState, type RefObject} from 'react'
import {availableUpscaleMode, isFsrUpscale, upscaledSize, type VideoUpscale} from '../../shared/upscaling'
import {fsrEasuFragment, fsrRcasFragment} from './fsr1shaders'

const vertexSource = `
attribute vec2 position;
varying vec2 uv;
void main() {
    uv = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
}`

// Separable Catmull–Rom reconstruction. The two middle weights on each
// axis share a bilinear sample, reducing sixteen reads to nine.
const fragmentSource = `
precision highp float;
uniform sampler2D source;
uniform vec2 size;
varying vec2 uv;
void main() {
    vec2 p = uv * size - 0.5;
    vec2 base = floor(p) + 0.5;
    vec2 f = fract(p);
    vec2 f2 = f * f;
    vec2 f3 = f2 * f;
    vec2 lo = -0.5 * f + f2 - 0.5 * f3;
    vec2 w1 = 1.0 - 2.5 * f2 + 1.5 * f3;
    vec2 w2 = 0.5 * f + 2.0 * f2 - 1.5 * f3;
    vec2 hi = -0.5 * f2 + 0.5 * f3;
    vec2 mid = w1 + w2;
    vec2 a = (base - 1.0) / size;
    vec2 b = (base + w2 / mid) / size;
    vec2 c = (base + 2.0) / size;
    vec3 colour =
        texture2D(source, vec2(a.x, a.y)).rgb * lo.x * lo.y +
        texture2D(source, vec2(b.x, a.y)).rgb * mid.x * lo.y +
        texture2D(source, vec2(c.x, a.y)).rgb * hi.x * lo.y +
        texture2D(source, vec2(a.x, b.y)).rgb * lo.x * mid.y +
        texture2D(source, vec2(b.x, b.y)).rgb * mid.x * mid.y +
        texture2D(source, vec2(c.x, b.y)).rgb * hi.x * mid.y +
        texture2D(source, vec2(a.x, c.y)).rgb * lo.x * hi.y +
        texture2D(source, vec2(b.x, c.y)).rgb * mid.x * hi.y +
        texture2D(source, vec2(c.x, c.y)).rgb * hi.x * hi.y;
    gl_FragColor = vec4(clamp(colour, 0.0, 1.0), 1.0);
}`

export function startUpscaler(video: HTMLVideoElement, mode: VideoUpscale, onStatus: (value: string) => void) {
    if (!video.requestVideoFrameCallback || !video.cancelVideoFrameCallback) throw Error('Video frame callbacks unavailable')
    const canvas = document.createElement('canvas')
    canvas.className = 'v3-upscaled-video'
    canvas.setAttribute('aria-hidden', 'true')
    const context = canvas.getContext('webgl', {alpha: false, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true})
    if (!context) throw Error('Accelerated WebGL is unavailable')
    const gl = context

    const fsr = isFsrUpscale(mode)
    const buffer = gl.createBuffer()
    const sourceTexture = gl.createTexture()
    const intermediate = fsr ? gl.createTexture() : null
    const framebuffer = fsr ? gl.createFramebuffer() : null
    const shaders: WebGLShader[] = []
    const programs: WebGLProgram[] = []
    let width = 0
    let height = 0
    let frame: number | undefined
    let stopped = false
    const stop = () => {
        if (stopped) return
        stopped = true
        if (frame !== undefined) video.cancelVideoFrameCallback(frame)
        canvas.removeEventListener('webglcontextlost', fallback)
        canvas.remove()
        for (const shader of shaders) gl.deleteShader(shader)
        gl.deleteFramebuffer(framebuffer)
        gl.deleteTexture(intermediate)
        gl.deleteTexture(sourceTexture)
        gl.deleteBuffer(buffer)
        for (const program of programs) gl.deleteProgram(program)
        gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
    const fallback = () => {
        stop()
        onStatus('GPU upscaling is unavailable. Using standard playback.')
    }
    const compile = (type: number, source: string) => {
        const shader = gl.createShader(type)
        if (!shader) throw Error('WebGL shader unavailable')
        shaders.push(shader)
        gl.shaderSource(shader, source)
        gl.compileShader(shader)
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error('WebGL shader failed')
        return shader
    }
    const createPass = (vertex: WebGLShader, fragment: string) => {
        const program = gl.createProgram()
        if (!program) throw Error('WebGL program unavailable')
        programs.push(program)
        gl.attachShader(program, vertex)
        gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment))
        gl.bindAttribLocation(program, 0, 'position')
        gl.linkProgram(program)
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('WebGL program failed')
        gl.useProgram(program)
        gl.uniform1i(gl.getUniformLocation(program, 'source'), 0)
        return {program, sizeUniform: gl.getUniformLocation(program, 'size')}
    }
    const configureTexture = (texture: WebGLTexture, filter: number) => {
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    }

    try {
        if (!buffer || !sourceTexture || (fsr && (!intermediate || !framebuffer))) throw Error('WebGL allocation failed')
        const vertex = compile(gl.VERTEX_SHADER, vertexSource)
        const scalePass = createPass(vertex, fsr ? fsrEasuFragment : fragmentSource)
        const sharpenPass = fsr ? createPass(vertex, fsrRcasFragment) : undefined
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW)
        gl.enableVertexAttribArray(0)
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
        configureTexture(sourceTexture, fsr ? gl.NEAREST : gl.LINEAR)
        if (intermediate) configureTexture(intermediate, gl.NEAREST)
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
        const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array
        const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
        let size: ReturnType<typeof upscaledSize> = null
        function draw() {
            frame = undefined
            try {
                const nextWidth = video.videoWidth
                const nextHeight = video.videoHeight
                if (video.readyState >= 2 && nextWidth > 0 && nextHeight > 0) {
                    const resized = nextWidth !== width || nextHeight !== height
                    if (resized) {
                        width = nextWidth
                        height = nextHeight
                        size = upscaledSize(width, height, mode, Math.min(viewport[0], limit), Math.min(viewport[1], limit))
                        if (!size) {
                            canvas.remove()
                            onStatus('Playing at source size. No larger GPU output is available for this target.')
                        } else {
                            canvas.width = size.width
                            canvas.height = size.height
                            gl.viewport(0, 0, size.width, size.height)
                            gl.useProgram(scalePass.program)
                            gl.uniform2f(scalePass.sizeUniform, width, height)
                            if (sharpenPass) {
                                gl.bindTexture(gl.TEXTURE_2D, intermediate)
                                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size.width, size.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
                                gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
                                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, intermediate, 0)
                                if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('FSR framebuffer unavailable')
                                gl.useProgram(sharpenPass.program)
                                gl.uniform2f(sharpenPass.sizeUniform, size.width, size.height)
                            }
                        }
                    }
                    if (size) {
                        gl.bindTexture(gl.TEXTURE_2D, sourceTexture)
                        if (resized) {
                            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
                            if (gl.getError() !== gl.NO_ERROR || gl.drawingBufferWidth !== size.width || gl.drawingBufferHeight !== size.height) throw Error('Upscale framebuffer unavailable')
                        } else {
                            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video)
                        }
                        gl.useProgram(scalePass.program)
                        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
                        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
                        if (sharpenPass) {
                            gl.bindFramebuffer(gl.FRAMEBUFFER, null)
                            gl.useProgram(sharpenPass.program)
                            gl.bindTexture(gl.TEXTURE_2D, intermediate)
                            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
                        }
                        if (resized && gl.getError() !== gl.NO_ERROR) throw Error('Upscale draw failed')
                        const output = fsr ? 'AMD FSR 1' : 'GPU'
                        if (!canvas.isConnected && video.parentElement) {
                            video.after(canvas)
                            onStatus(`${width} × ${height} source · ${size.width} × ${size.height} ${output} output`)
                        } else if (resized) {
                            onStatus(`${width} × ${height} source · ${size.width} × ${size.height} ${output} output`)
                        }
                    }
                }
                if (!stopped) frame = video.requestVideoFrameCallback(draw)
            } catch { fallback() }
        }
        canvas.addEventListener('webglcontextlost', fallback)
        frame = video.requestVideoFrameCallback(draw)
        return stop
    } catch (error) {
        stop()
        throw error
    }
}

export function useStreamUpscaling(surface: RefObject<HTMLDivElement | null>, mode: VideoUpscale, playing: boolean) {
    const [status, setStatus] = useState('')
    const selectedMode = availableUpscaleMode(mode, process.env.NEXT_PUBLIC_BUILD_TARGET === 'electron')
    useEffect(() => {
        setStatus('')
        const host = surface.current
        if (!host || !playing || selectedMode === 'off') return
        let target: HTMLVideoElement | undefined
        let stop: (() => void) | undefined
        function sync() {
            const video = host?.querySelector<HTMLVideoElement>('#playerContainer video') ?? undefined
            if (video === target) return
            stop?.()
            target = video
            if (!video) return
            setStatus('Waiting for video to upscale…')
            try { stop = startUpscaler(video, selectedMode, setStatus) }
            catch { setStatus('GPU upscaling is unavailable. Using standard playback.') }
        }
        const observer = new MutationObserver(sync)
        observer.observe(host, {childList: true, subtree: true})
        sync()
        return () => { observer.disconnect(); stop?.() }
    }, [surface, selectedMode, playing])
    return status
}
