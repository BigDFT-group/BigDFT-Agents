---
name: bigdft-gpu-rikyu
description: Build, launch, and benchmark GPU BigDFT on RIKYU (RIKEN AI4S). Use for CUDA PSolver exact exchange or OpenCL wavelet convolutions, for concurrent independent one-GPU runs, and to diagnose GPU binding, MPI transport, exact-exchange memory limits, and backend selection.
---

# Run GPU BigDFT on RIKYU

Use the RIKYU facility guidance in HPC Rookery for job submission, quotas, GPU counts, and launcher details. Use the project's allocation and keep builds, inputs, and timing outputs on its data filesystem. The [RIKYU affinity update](https://github.com/william-dawson/hpc-rookery/pull/25) explains GPU placement and why CUDA-aware MPI needs device selection before MPI initialization.

Choose the GPU path that matches the calculation. The accelerator keys configure different parts of BigDFT.

| Work | Input |
| --- | --- |
| Native cubic HF or hybrid exchange through CUDA PSolver | `psolver: {setup: {accel: CUDA, use_gpu_direct: true}}` |
| Pure-GGA wavelet convolutions through OpenCL | `perf: {accel: OCLGPU, blas: false}` with `psolver: {setup: {accel: none}}` |
| CPU convolution control for the same GGA calculation | `perf: {accel: "NO", blas: false}` with the same functional, grid, and Poisson solver |

1. **Verify the build on a compute node.** Inspect the feature summary and resolved libraries. CUDA support does not enable OpenCL. For OpenCL, check that the ICD loader enumerates an NVIDIA GPU. Enable OpenCL in LibOrbs and BigDFT and provide the Khronos headers and loader at build time. The proprietary NVIDIA driver supplies the GPU ICD.
2. **For one distributed calculation, use the MPI-capable NVIDIA HPC SDK module and launch with `mpirun`.** On the tested four-GPU RIKYU nodes, GPUs 0–1 are local to CPU NUMA domain 0 and GPUs 2–3 to domain 1. Start with one rank per GPU and `--map-by ppr:2:numa:PE=16 --rank-by fill --bind-to core --report-bindings` for a full node. Request four MPI slots per node in the Slurm job. Verify the node's topology before reusing this placement on a different allocation.
3. **For inter-node CUDA exact exchange, select the GPU before MPI initialization.** In a build that implements `BIGDFT_CUDA_PREINIT`, set it to `1` and pass it to all ranks through `mpirun`. BigDFT uses the launcher-local rank modulo the visible GPU count. Preserve visibility of the allocated GPUs because OP2P uses their count in its memory estimate. Start with default UCX and no per-rank `UCX_NET_DEVICES` override. The legacy `UCX_PROTO_ENABLE=n` setting is a fallback for the tested stack, with a performance cost.
4. **Confirm the path from a real run.** Look for CUDA PSolver initialization and exact-exchange timings in HF or hybrid runs, or `Material acceleration: OpenCL` and one or more used OpenCL devices in the GGA log. Inspect actual CPU/GPU binding, solver warnings, a matched energy check, and the final result. OpenCL initialization can include kernel compilation. For OP2P, memory pressure can change the symmetric work schedule and increase the number of pair solves. Compare setup, warm phases, and whole-job walltime separately.

If a large **CUDA exact-exchange** run stops during allocation, check both the signed 32-bit orbital-panel count and GPU and host memory. Include the atomic input guess in the estimate. See [exchange memory troubleshooting](references/exchange-memory.md) for the checks, switches, and verified 32-rank placement.

For **independent one-GPU calculations** in one allocation, use `srun --mpi=none` to place worker shells with one GPU each. Each worker launches its own local `mpirun -np 1` in a separate directory. Verify physical GPU UUIDs because every isolated worker can see its assigned GPU as device zero. See the [independent-run recipe and placement checks](references/independent-runs.md).

See [build and run examples and measured timings](references/rikyu-runs.md) for reusable launch settings, benchmark scope, and failure diagnoses.
