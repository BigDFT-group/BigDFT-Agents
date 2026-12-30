# Troubleshoot CUDA exact-exchange memory on RIKYU

## Check the count and the bytes separately

1. Find the fine ISF grid under `Poisson Solver: Box` and multiply its three dimensions to get the number of FP64 values in an orbital on the grid. Read the maximum number of local orbitals from both `Orbitals Repartition` and `Inputguess Orbitals Repartition`. The atomic guess can have more functions than the occupied SCF basis.
2. For each phase, multiply the grid size by its largest rank-local block. The tested OP2P/CUDA path requires the block to fit a signed 32-bit element count (2,147,483,647). Some intermediate expressions in the tested build use default integers, including twice the local block size in the GPU memory estimate. Use wide arithmetic for the check and keep both products within range. `f_subptr: invalid element count` or a failure in `gpumalloc_interface` can result from overflow even when memory is available.
3. Budget GPU and host memory separately. One FP64 block is 8 bytes per element. Symmetric GPU-resident OP2P can need up to seven such panels per rank (two local, two data exchange, three result exchange). Multiply by the number of colocated ranks and leave headroom for FFT plans, CUDA contexts, MPI, and other allocations. The panel estimate is an upper estimate for these seven buffers, with additional memory elsewhere. Native OP2P reuses a pair-density workspace. The pair count determines work, while the packed orbital and result panels dominate this allocation.
4. To shrink the block, increase the **total MPI rank count**. To keep the bytes per GPU and the host RAM per node under control, spread those ranks over more GPUs and nodes. A Linux OOM kill points to host memory pressure. Sample device memory over several SCF cycles because the allocation profile can change after the initial pass.

## Set the transport and placement

Use `perf.exctxpar: OP2P` (the default), `psolver.setup.accel: CUDA`, and `psolver.setup.use_gpu_direct: true` for the tested GPU-resident path. In the WRL100 build, `use_gpu_direct: false` controls the PSolver-side use of device-resident pair data, while OP2P makes a separate GPU-buffer decision. Treat the allocation warnings as the evidence of the actual path. `keep_gpu_memory` does not remove OP2P's count limits.

For two ranks per GPU on a full four-GPU RIKYU node, request eight Slurm tasks per node and eight cores per task. With the matching HPC-X module, launch with `mpirun --map-by ppr:4:numa:PE=8 --rank-by fill --bind-to core --report-bindings`. Use `BIGDFT_CUDA_PREINIT=1` with a build that supports it. Preserve all four GPUs in each rank's visible set and reorder that set so ranks 0–1 share GPU 0, ranks 2–3 share GPU 1, and so on. For each launcher-local rank `r`, swap entries `r / 2` and `r % 4` in the original visible list using integer arithmetic. BigDFT selects the device at index `r % 4` in the reordered list. Verify the mapping and CPU affinity from the actual launch.

A warning about skipping result exchange means OP2P keeps its device buffers and recomputes remote results. A warning about the non-GPU-direct version means the OP2P exchange buffers are host-staged. Both modes can still use CUDA for the Poisson solves. Use the schedule and completed timings when planning walltime. Verify the final gradient and forces before using a result as a reference.

## Worked case on 16 GB200 GPUs

WRL100 was an isolated 140-water, 560-occupied-orbital HF calculation. On the 319 × 321 × 319 grid, eight ranks gave 2.287 billion elements in the largest occupied block and 3.430 billion in the largest atomic guess block. With 32 ranks over four nodes, those maxima were 588 million and 882 million. Two ranks per GPU gave a symmetric-panel budget of about 61 GiB per GPU for the SCF and 92 GiB for the atomic guess, before other workspaces.

RIKYU job 747484 converged in 4,211 s with gradient norm 5.85 × 10⁻⁶. Peak sampled GPU use was 165 GiB on the first node. Occupied-orbital exchange took 110–111 s per pass with symmetric GPU buffers, 204–205 s when BigDFT recomputed remote results, and 419–425 s on two late host-staged passes.
