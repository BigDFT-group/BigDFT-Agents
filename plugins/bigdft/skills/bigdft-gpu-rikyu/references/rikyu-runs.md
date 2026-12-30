# GPU BigDFT recipes and measurements on RIKYU

## Build

Start from BigDFT's RIKYU build configuration. Use the same NVIDIA HPC SDK and HPC-X module for compilation and execution. The tests below used `nvhpc-hpcx-cuda13/26.9` with CUDA 13.3 on GB200. For CUDA PSolver, configure with `--enable-cuda-gpu=yes --with-cuda-path="$CUDA_ROOT"` and point the include and link search paths at the matching toolkit and math libraries. Check for CUDA in the configure summary and verify how `bigdft` resolves `libcudart`, `libcublas`, and `libcufft` on a compute node.

For OpenCL wavelet convolutions, enable OpenCL in **both** LibOrbs and BigDFT with `--enable-opencl --with-ocl-path="$OCL_ROOT"`. If the cluster supplies only a versioned ICD loader, stage Khronos headers under `$OCL_ROOT/include/CL` and link `$OCL_ROOT/lib/libOpenCL.so` to the installed `libOpenCL.so.1`. Use `clinfo -l` if available on the compute node and verify it lists an NVIDIA GPU. The driver ICD and loader are separate libraries.

With NVHPC and recent Khronos headers, check for implicit C declarations of `malloc` and `free` in the OpenCL build. An undeclared `malloc` can truncate the returned pointer on AArch64 and crash inside `clGetPlatformIDs`. If the checkout lacks the required standard includes, build the OpenCL C sources with `-D_GNU_SOURCE -include stdlib.h` or add `#include <stdlib.h>` to the affected sources.

## CUDA PSolver exact exchange

For HF, set `dft.ixc: HF`. For a hybrid, select the desired hybrid functional. In both cases set:

```yaml
psolver:
  setup:
    accel: CUDA
    use_gpu_direct: true
```

Example for two four-GPU nodes. Set the Slurm account and any site-specific QoS according to the allocation. Set `BIGDFT` to the CUDA-enabled executable and launch from the input directory.

```bash
#!/usr/bin/env bash
#SBATCH --partition=gpu
#SBATCH --nodes=2
#SBATCH --ntasks-per-node=4
#SBATCH --cpus-per-task=16
#SBATCH --gpus-per-node=4

set -euo pipefail
module purge
module load nvhpc-hpcx-cuda13/26.9
export OMP_NUM_THREADS=16 OMP_PLACES=cores OMP_PROC_BIND=close
export NVPL_BLAS_NUM_THREADS=1 NVPL_LAPACK_NUM_THREADS=1
export OMPI_MCA_pml=ucx OMPI_MCA_coll_ucc_enable=0
export BIGDFT_CUDA_PREINIT=1
mpirun -np "$SLURM_NTASKS" --map-by ppr:2:numa:PE=16 --rank-by fill \
  --bind-to core --report-bindings -x BIGDFT_CUDA_PREINIT \
  -x OMP_NUM_THREADS -x OMP_PLACES -x OMP_PROC_BIND "${BIGDFT:?}"
```

Use a build containing the pre-MPI CUDA device-selection change ([BigDFT merge request !475](https://gitlab.com/l_sim/bigdft-suite/-/merge_requests/475)). With the default UCX protocol, selecting the GPU later can cause `cannot find remote protocol` during CUDA rendezvous transfers. If using a build without early selection, the tested fallback was `UCX_PROTO_ENABLE=n`. Keep allocations, visibility, and rank placement consistent during comparisons.

### Fixed-step CUDA measurement

64-bit native cubic HF, 48 isolated waters (192 occupied orbitals), `hgrids: 0.4` bohr, four wavefunction steps and one initial exchange application, eight GB200s across two nodes, one MPI rank per GPU with 16 threads per rank. Warm exchange is the median of the four phases after the initial application. Whole-job time includes the initial guess and wavefunction optimization.

| Launch | Initial exchange | Warm exchange | Walltime | RIKYU job |
| --- | ---: | ---: | ---: | --- |
| Legacy UCX protocol | 40 s | 18 s | 149.26 s | 742727 |
| Pre-MPI GPU selection, default UCX protocol | 24 s | 10 s | 88.50 s | 744245 |

The final fixed-step energy was −811.860690689724 Ha with early selection, within 10⁻¹² Ha of the legacy control. These timings describe this input and rank layout. Check memory-dependent OP2P scheduling if the grid or rank count changes.

## OpenCL convolutions for pure PBE

Use one GPU and one MPI rank for the first check. The Poisson solve stays on the CPU in this recipe.

```yaml
dft:
  ixc: PBE
perf:
  accel: OCLGPU
  blas: false
psolver:
  setup:
    accel: none
```

Load the same module as above and request one GPU and 16 CPU cores in Slurm. Launch with `mpirun -np 1 --map-by slot:PE=16 --bind-to core --report-bindings "$BIGDFT"`. Verify the final energy and forces against a separate run with `perf.accel: "NO"`. Quote `"NO"` so YAML readers preserve the string. Keep the positions, grid, functional, CPU thread settings, and iteration count fixed.

### Fixed-step PBE measurement

Isolated water clusters, `hgrids: 0.4` bohr, six wavefunction steps. Both modes used the same executable, one rank and 16 CPU threads. The GPU runs used one GB200. Times are seconds from RIKYU job 744319.

| Waters | CPU wall | OpenCL wall | CPU wavefunction optimization | OpenCL wavefunction optimization | CPU/OpenCL walltime ratio |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 8 | 6.99 | 7.11 | 2.8 | 1.9 | 0.98× |
| 32 | 39.31 | 22.72 | 28 | 16 | 1.73× |

Wavefunction optimization is the `WFN_OPT` total in `time.yaml` and includes CPU work and transfers. Walltime includes process launch and OpenCL initialization, so report both when comparing small systems. These are single runs. Final CPU/OpenCL energies agreed within 3.4 × 10⁻¹¹ Ha and all force components within 1.7 × 10⁻¹³ Ha/bohr. The benchmark used a CUDA build relinked with the OpenCL objects and the standard-library include workaround above.
