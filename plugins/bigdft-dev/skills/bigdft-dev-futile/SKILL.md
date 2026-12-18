---
name: bigdft-dev-futile
description: Guide for writing Fortran code using the Futile library (dictionaries, memory management, borrowed views, YAML I/O, error handling, timing, MPI wrappers, f_unittests unit tests). Use when developing or modifying BigDFT Fortran source code.
user-invocable: true
allowed-tools: Read, Write, Bash, Glob, Grep
---

# Futile Library Developer Guide

Futile is BigDFT's foundational Fortran utility library. It provides Python-like dictionaries, tracked memory allocation, YAML I/O, structured error handling, timing/profiling, and MPI wrappers. All BigDFT Fortran code uses these facilities.

This skill helps write correct Fortran code using futile conventions. When the user asks to write or modify Fortran code in the BigDFT codebase, apply these patterns.

## Program Structure

Every program or module using futile follows this skeleton:

```fortran
program my_program
  use futile
  implicit none

  ! Declarations...

  call f_lib_initialize()

  ! ... main code using futile facilities ...

  call f_lib_finalize()
end program
```

`f_lib_initialize()` sets up error handling, memory tracking, timing, and environment variables. `f_lib_finalize()` prints profiling reports and checks for memory leaks. Both are mandatory.

For subroutines/modules that are called from code already initialized, just `use futile` (or specific submodules) and skip init/finalize.

## Dictionaries

Futile dictionaries are the central data structure -- they map directly to YAML and Python dicts. They are pointer-based linked trees.

### Declaration

```fortran
type(dictionary), pointer :: dict, child, iter
```

Dictionaries **must** be declared as pointers.

### Creation and Cleanup

```fortran
! Empty dictionary
call dict_init(dict)

! From key-value pairs using .is. operator
dict => dict_new(['key1' .is. 'value1', 'key2' .is. 'value2'])

! From list items using .item. operator
dict => list_new([.item. 'first', .item. 'second', .item. 'third'])

! Cleanup -- frees all children recursively
call dict_free(dict)
```

### The // Operator (Key Access)

The `//` operator is the primary way to navigate and create dictionary entries. It returns a pointer to the child node, creating it if it doesn't exist:

```fortran
! Set values at any nesting depth
call set(dict // 'key', 'value')              ! string
call set(dict // 'key', 42)                   ! integer
call set(dict // 'key', 3.14d0)               ! double
call set(dict // 'key', .true.)               ! logical
call set(dict // 'key', (/1.0d0, 2.0d0/))    ! array
call set(dict // 'nested' // 'deep', 'val')   ! nested

! Access list items by index (0-based)
call set(dict // 0, 'first_item')
call set(dict // 1, 'second_item')
```

### Getting Values

Values are retrieved via assignment, which auto-converts types:

```fortran
character(len=256) :: sval
integer :: ival
real(f_double) :: dval
real(f_double), dimension(3) :: arr

sval = dict // 'key'              ! as string
ival = dict // 'key'              ! as integer
dval = dict // 'key'              ! as double
arr  = dict // 'array_key'        ! as array
```

Or explicitly:

```fortran
sval = dict_value(dict // 'key')  ! always returns string
```

### Querying

```fortran
! Check if key exists
if ('mykey' .in. dict) then ...
if ('mykey' .notin. dict) then ...
if (has_key(dict, 'mykey')) then ...

! Size
n = dict_len(dict)   ! number of items (for lists)
n = dict_size(dict)  ! number of keys (for mappings)

! Type testing
if (dict_isdict(dict // 'key')) then ...   ! is a nested dict?
if (dict_islist(dict // 'key')) then ...   ! is a list?
if (dict_isscalar(dict // 'key')) then ... ! is a scalar value?
```

### Iteration

```fortran
iter => dict_iter(dict)
do while(associated(iter))
  key = dict_key(iter)
  val = dict_value(iter)
  ! ... process ...
  iter => dict_next(iter)
end do
```

### Modification

```fortran
! Append to list
call add(dict, 'new_item')

! Remove key
call dict_remove(dict, 'key_to_remove')

! Pop (extract and remove)
child => dict .pop. 'key'
! ... use child ...
call dict_free(child)

! Deep copy
call dict_copy(dest, src)

! Merge (update dest with src values)
call dict_update(dest, src)
```

### Safe Access

```fortran
! .get. returns null if key missing (no error)
val = (dict .get. 'maybe_key')
```

## YAML Output

Futile can write structured YAML output directly from Fortran. This is used pervasively for logging and output. The output engine tracks indentation, nesting, and supports both **block style** (multi-line, human-readable) and **flow style** (compact, inline).

### Key-Value Pairs

```fortran
use yaml_output

call yaml_map('Label', value)     ! works for all types
call yaml_map('Energy', -42.5d0)
call yaml_map('Converged', .true.)
call yaml_map('Grid', (/0.4d0, 0.4d0, 0.4d0/))
call yaml_map('Name', 'water')

! With format control
call yaml_map('Energy', -42.5d0, fmt='(f12.6)')
```

`yaml_map` is a generic interface supporting scalars (integer, real, double, logical, character), 1D arrays (integer, double, character, logical), 2D arrays (integer, double), dictionaries, enumerators, and f_string types.

### Nested Mappings

```fortran
call yaml_mapping_open('Section')
  call yaml_map('key1', 'value1')
  call yaml_map('key2', 42)
  call yaml_mapping_open('Subsection')
    call yaml_map('nested_key', 3.14d0)
  call yaml_mapping_close()
call yaml_mapping_close()
```

Produces:
```yaml
Section:
  key1: value1
  key2: 42
  Subsection:
    nested_key: 3.14
```

### Sequences (Lists)

Each item in a sequence must be preceded by `yaml_sequence(advance='no')`:

```fortran
call yaml_sequence_open('Items')
  call yaml_sequence(advance='no')
    call yaml_mapping_open()
      call yaml_map('name', 'first')
      call yaml_map('value', 1)
    call yaml_mapping_close()
  call yaml_sequence(advance='no')
    call yaml_mapping_open()
      call yaml_map('name', 'second')
      call yaml_map('value', 2)
    call yaml_mapping_close()
call yaml_sequence_close()
```

Produces:
```yaml
Items:
- name: first
  value: 1
- name: second
  value: 2
```

### Flow Style (Compact Inline Output)

Flow style renders mappings as `{ }` and sequences as `[ ]` on a single line, similar to JSON. This is controlled by the `flow=.true.` parameter on `yaml_mapping_open`, `yaml_sequence_open`, and `yaml_dict_dump`.

#### Flow Mappings

```fortran
call yaml_mapping_open('Atom', flow=.true.)
  call yaml_map('symbol', 'O')
  call yaml_map('charge', 6)
  call yaml_map('mass', 15.999d0)
call yaml_mapping_close()
```

Produces:
```yaml
Atom: { symbol: O, charge: 6, mass:  15.99900000000000 }
```

Commas between entries are inserted automatically. The closing `}` is added by `yaml_mapping_close`.

#### Flow Sequences

```fortran
call yaml_sequence_open('Grid spacings', flow=.true.)
  call yaml_sequence(yaml_toa(0.4d0))
  call yaml_sequence(yaml_toa(0.4d0))
  call yaml_sequence(yaml_toa(0.4d0))
call yaml_sequence_close()
```

Produces:
```yaml
Grid spacings: [  0.4000000000000000,  0.4000000000000000,  0.4000000000000000 ]
```

#### Arrays Auto-Detect Flow

When you pass an array to `yaml_map`, it automatically chooses flow style if the formatted result fits on one line (within the 95-character limit), or block style if it doesn't:

```fortran
call yaml_map('Short', (/1.0d0, 2.0d0, 3.0d0/))
! Output: Short: [  1.000000000000000,  2.000000000000000,  3.000000000000000 ]

call yaml_map('Long', very_large_array)
! Output switches to block:
! Long:
!   -  1.000000000000000
!   -  2.000000000000000
!   ...
```

#### Nesting Flow Inside Block

Flow can be used selectively for inner structures while the outer structure remains in block style:

```fortran
call yaml_mapping_open('Calculation')
  call yaml_map('Method', 'PBE')
  call yaml_mapping_open('Cell', flow=.true.)
    call yaml_map('a', 10.0d0)
    call yaml_map('b', 10.0d0)
    call yaml_map('c', 20.0d0)
  call yaml_mapping_close()
  call yaml_map('Converged', .true.)
call yaml_mapping_close()
```

Produces:
```yaml
Calculation:
  Method: PBE
  Cell: { a:  10.00000000000000, b:  10.00000000000000, c:  20.00000000000000 }
  Converged: Yes
```

Once inside a flow context, all nested structures remain in flow style until the flow-level mapping or sequence is closed.

### Comments and Formatting

```fortran
call yaml_comment('This is a comment')           ! # This is a comment
call yaml_comment('Section Header', hfill='~')   ! fills line with ~
call yaml_comment('Separator', hfill='=')         ! fills line with =
call yaml_newline()                               ! blank line

! Tabbing for column alignment
call yaml_map('Energy', etot, tabbing=40)         ! colon at column 40
```

### Documents

```fortran
call yaml_new_document()    ! starts a new YAML document (---)
! ... content ...
call yaml_release_document()
```

### Output Streams

By default, YAML goes to stdout. You can redirect to a file unit:

```fortran
call yaml_set_stream(unit=unt, filename='output.yaml')
! ... all subsequent yaml_* calls go to this unit ...
call yaml_close_stream(unit=unt)
```

All `yaml_*` routines accept an optional `unit=` parameter to target a specific stream.

### Advance Control

The `advance` parameter controls whether a newline is appended:
- `advance='yes'` (default in block mode): end with newline
- `advance='no'` (default in flow mode): continue on same line

In flow mode, advance automatically defaults to `'no'` so everything stays on one line. In block mode, it defaults to `'yes'`.

### Number Formatting Defaults

| Type | Default Format | Example |
|------|---------------|---------|
| Integer | `(i0)` | `42` |
| Real (single) | `(1pe18.9)` | `4.200000000E+01` |
| Real (double) | `(1pg26.16e3)` | `42.00000000000000` |
| Logical | Yes/No | `Yes` |

Override with `fmt=`:
```fortran
call yaml_map('Energy', etot, fmt='(f12.6)')    ! -42.500000
call yaml_map('Coord', x, fmt='(es10.3)')       ! 1.234E+00
```

### Dumping a Dictionary as YAML

```fortran
call yaml_dict_dump(dict)                     ! to stdout, block style
call yaml_dict_dump(dict, unit=unt)           ! to file unit
call yaml_dict_dump(dict, flow=.true.)        ! compact flow style
call yaml_dict_dump(dict, verbatim=.true.)    ! with debug comments
```

When `flow=.true.`, `yaml_dict_dump` uses intelligent auto-detection: small leaf-level dictionaries (1-5 scalar entries) are rendered inline as `{ }`, while larger or nested structures remain in block style.

**Note:** `yaml_dict_dump` writes into the current YAML stream. If called inside an already-open mapping, the output merges into that context. For clean standalone output, call it outside of any open mapping/sequence.

## YAML Parsing

### From File

```fortran
use yaml_parse

type(dictionary), pointer :: dict
call yaml_parse_from_file(dict, 'input.yaml')
! ... use dict ...
call dict_free(dict)
```

### From String

```fortran
character(len=*), parameter :: yaml_str = &
  "key1: value1" // char(10) // &
  "key2: 42" // char(10) // &
  "nested:" // char(10) // &
  "  key3: hello"

call yaml_parse_from_string(dict, yaml_str)
```

### Quick Load

```fortran
dict => yaml_load("key1: value1, key2: 42")
```

## Memory Allocation

Futile replaces raw Fortran `allocate`/`deallocate` with tracked, profiled allocation.

### Basic Allocation

```fortran
real(f_double), dimension(:), allocatable :: arr
real(f_double), dimension(:,:), allocatable :: mat
integer, dimension(:), pointer :: iptr

! Allocate with tracking
arr = f_malloc(1000, id='arr')

! Allocate and zero-initialize
arr = f_malloc0(1000, id='arr')

! Multi-dimensional
mat = f_malloc((/100, 200/), id='mat')

! Pointer allocation
iptr = f_malloc_ptr(500, id='iptr')
iptr = f_malloc0_ptr(500, id='iptr')  ! zero-initialized

! Custom bounds
arr = f_malloc(1.to.100, id='arr')
mat = f_malloc((/0.to.99, 1.to.50/), id='mat')

! Deallocation
call f_free(arr)
call f_free(mat)
call f_free_ptr(iptr)
```

The `id=` parameter names the array for profiling reports. Always provide it.

### Supported Types and Ranks

Allocation works for all intrinsic types up to rank 7:
- `integer(f_integer)`, `integer(f_long)`
- `real(f_simple)`, `real(f_double)`
- `complex(f_double)`
- `logical`
- `character(len=*)`

Use futile kind parameters (`f_integer`, `f_long`, `f_double`, `f_simple`) from `f_precisions`.

### Routine-Level Profiling

```fortran
subroutine my_computation(n)
  use futile
  implicit none
  integer, intent(in) :: n
  real(f_double), dimension(:), allocatable :: work

  call f_routine(id='my_computation')

  work = f_malloc(n, id='work')
  ! ... compute ...
  call f_free(work)

  call f_release_routine()
end subroutine
```

`f_routine`/`f_release_routine` bracket a scope for memory and timing profiling. The profiling report at finalization groups allocations by routine.

### Utility Operations

```fortran
call f_zero(arr)                    ! zero-fill
call f_memcpy(dest=dst, src=src)    ! copy arrays
diff = f_maxdiff(arr1, arr2)        ! max element difference
nbytes = f_sizeof(arr)              ! size in bytes
addr = f_loc(arr)                   ! memory address
```

For character/integer conversions through `f_memcpy`, count one integer element
per character. Use `size(integer_array)` for capacity; its byte size is larger
and can hide an undersized buffer. These overloads convert character codes;
use string parsing for numeric text.

### Borrowed Views (f_subptr, f_map_ptr, f_loc)

These forms come from bigdft-suite !471 (branch `compiler-diagnostics-ci-review`);
check that the user's futile has `flib/f_map_ptr.f90` before relying on them.

```fortran
real(f_double), dimension(:), allocatable, target :: owner
real(f_double), dimension(:), pointer :: flat
real(f_double), dimension(:,:), pointer :: table

flat = f_subptr(owner, from=3, n=6)        ! rank 1, elements 3..8 of owner
table = f_subptr(owner, from=3, shape=[2,3]) ! ranks 2-7 need shape=
table = f_subptr(owner(3), shape=[2,3])      ! scalar start (F77 idiom)
call f_map_ptr(table, f_loc(owner(3)), [-1,4], [0,6]) ! explicit bounds
```

- `f_subptr` returns a borrowed window assigned with `=` (not `=>`) to a pointer
  of any ABI type and kind; the receiver may have another type than the source
  (`from` counts source elements, `n`/`size`/`shape` count receiver elements).
- A window without storage (zero size) leaves the pointer **unassociated**:
  test `associated(p)` rather than `size(p) == 0`.
- The source must be contiguous. `f_map_ptr` compares `f_loc` addresses and
  raises an error when the compiler passed a copy. Classic Flang and nvfortran
  copy strided actuals before the call (non-conforming), so there the view is
  on the copy; never pass strided sections.
- `f_loc(x)` is a typed generic over the ABI kinds returning
  `integer(f_address)`; use it to compare addresses
  (`f_loc(a(1)) == f_loc(b)`) instead of `c_associated(c_loc(...))`.
- Plain receivers work; no `contiguous` attribute is required on the caller's
  pointer with this design.

## Error Handling

Futile provides structured error handling with a try-catch pattern.

### Defining Errors

```fortran
integer :: ERR_MY_ERROR

call f_err_define( &
  err_name='ERR_MY_ERROR', &
  err_msg='Description of what went wrong', &
  err_action='Suggested recovery action', &
  err_id=ERR_MY_ERROR)
```

### Raising Errors

```fortran
! Conditional raise (most common pattern)
if (f_err_raise(n < 0, 'n must be non-negative', err_id=ERR_MY_ERROR)) return

! Unconditional throw
call f_err_throw('Something failed', err_id=ERR_MY_ERROR)
```

`f_err_raise` returns `.true.` if the error was raised, so the `if (...) return` pattern propagates the error to the caller.

### Checking and Retrieving Errors

```fortran
! Check if any error occurred
if (f_err_check()) then ...

! Check for specific error
if (f_err_check(err_id=ERR_MY_ERROR)) then ...
if (f_err_check(err_name='ERR_MY_ERROR')) then ...

! Get last error
ierr = f_get_last_error(msg)

! Pop error from stack
call f_err_pop(err_id=ierr, add_msg=msg)

! Count errors
n = f_get_no_of_errors()
```

### Try-Catch Pattern

```fortran
type(dictionary), pointer :: exceptions

call f_err_open_try()

  ! Code that might raise errors
  call risky_operation()

call f_err_close_try(exceptions)

if (associated(exceptions)) then
  ! Handle errors -- exceptions is a dictionary of errors
  call yaml_dict_dump(exceptions)
  call dict_free(exceptions)
end if
```

Try blocks can be nested. Each level captures errors independently.

### Error Callbacks

```fortran
! Set custom handler
call f_err_set_callback(my_handler)
! ... code that might error ...
call f_err_unset_callback()

! Override severe error behavior (default: abort)
call f_err_severe_override(my_severe_handler)
! ... code ...
call f_err_severe_restore()
```

## Timing and Profiling

### Defining Categories

```fortran
integer :: TCAT_MY_OPERATION

call f_timing_category_group('MyModule', 'Description of timing group')
call f_timing_category('My Operation', 'MyModule', &
     'What this operation does', TCAT_MY_OPERATION)
```

### Timing Code Sections

```fortran
! Method 1: Profile scope
call f_profile(TCAT_MY_OPERATION)
! ... timed code ...
call f_profile_end(TCAT_MY_OPERATION)

! Method 2: Manual timing
call f_timing(TCAT_MY_OPERATION, 'ON')
! ... timed code ...
call f_timing(TCAT_MY_OPERATION, 'OF')
```

### Wall Clock

```fortran
integer(f_long) :: t0, t1

t0 = f_time()                              ! nanoseconds
! ... work ...
t1 = f_time()
call yaml_map('Elapsed (s)', real(t1 - t0, f_double) * 1.d-9)
call yaml_map('Elapsed', f_humantime(t1 - t0))  ! human-readable
```

## MPI Wrappers

### Initialization

```fortran
use wrapper_MPI

call mpiinit()
iproc = mpirank()
nproc = mpisize()
```

### MPI Environment Type

```fortran
type(mpi_environment) :: mpi_env

call mpi_environment_set(mpi_env, MPI_COMM_WORLD)
! mpi_env%iproc, mpi_env%nproc available
```

### Collective Operations

```fortran
! Allreduce (sum)
call fmpi_allreduce(buffer, op=FMPI_SUM)

! Allreduce into specific destination
call fmpi_allreduce(sendbuf, recvbuf, FMPI_SUM)

! Barrier
call fmpi_barrier()

! Get communicator
comm = fmpi_comm()
```

Futile MPI wrappers handle profiling and error checking automatically.

When changing the wrappers themselves:

- Resolve optional `comm` and `tag` arguments into local defaults before passing
  them to raw MPI calls. For communicators, use `mpi_comm = fmpi_comm(comm)`.
- Use `FMPI_STATUS_IGNORE` for `MPI_WAIT`; `FMPI_STATUSES_IGNORE` is for calls
  accepting an array of statuses, such as `MPI_WAITALL`.
- Match send and receive element types. The byte allreduce overload requires
  `logical(f_byte)` for both buffers. Operands modified by multi-scalar reductions
  must be writable variables, including optional operands.
- Include the root rank in raw `MPI_REDUCE` calls, before the communicator.
- In the corrected `mpigathered_d2` implementation, the caller owns the returned
  pointer on every rank and releases it with `f_free_ptr`. Gathered data is
  meaningful on the root; cleanup is still required on non-root ranks.

### Fake MPI

When compiled without MPI, futile provides `MPIfake` with no-op stubs so serial code compiles without `#ifdef` guards.

## String Utilities

### YAML String Conversion

```fortran
use yaml_strings

character(len=256) :: s

s = yaml_toa(42)           ! integer to string: "42"
s = yaml_toa(3.14d0)       ! double to string: " 3.140000000000000"
s = yaml_toa(.true.)       ! logical to string: "Yes"
s = yaml_toa((/1,2,3/))   ! array to string: "[ 1, 2, 3 ]"

! With custom format
s = yaml_toa(3.14d0, fmt='(f6.2)')   ! " 3.14"
```

`yaml_toa` supports integer, long integer, real, double, logical, complex, character, and 1D arrays of integer, double, and logical. The result is a trimmed string (max 95 characters). For arrays, it produces a flow-style `[ ... ]` string. Useful for constructing formatted strings or passing to `yaml_sequence`.

### String Operations

```fortran
! Concatenation with type conversion (// operator overloaded)
s = 'Value is ' // yaml_toa(42)

! Case-insensitive comparison
if ('PBE' .eqv. 'pbe') then ...

! Copy (handles length mismatch safely)
call f_strcpy(dest, src)
```

## Precision Types

Always use futile's portable kind parameters:

```fortran
use f_precisions

integer(f_integer) :: i        ! 32-bit integer
integer(f_long) :: li          ! 64-bit integer
real(f_simple) :: r            ! single precision
real(f_double) :: d            ! double precision
```

Choose the kind before evaluating arithmetic: `16_f_long**k` avoids default-kind
overflow that a subsequent `int(16**k, kind=f_long)` cannot repair. Keep element
counts, byte sizes, and alignment calculations distinct.

At C interfaces, match the C prototype using `iso_c_binding`: `c_size_t` for
`size_t`, `c_int` for `int`, and `c_ptr` for pointers. Match argument count,
`value`, and output `intent` as well; a fake backend must preserve the public
interface and wrap a C allocator with its actual prototype.

## Enumerators

Futile enumerators associate strings with integers:

```fortran
use f_enums

type(f_enumerator) :: method

method = f_enumerator('FIRE', 1, null())

! Compare with integer or string
if (method == 1) then ...
if (method == 'FIRE') then ...

! Convert
ival = toi(method)    ! to integer
sval = toa(method)    ! to string
```

## Reference Counting

For objects that need shared ownership:

```fortran
use f_refcnts

type(f_reference_counter) :: ref

ref = f_ref_new('my_object')
if (f_associated(ref)) then ...
call f_unref(ref, count)    ! decrement, get remaining count
call f_ref_free(ref)        ! release when count reaches 0
```

## Common Patterns in BigDFT Code

### Input Variable Processing

BigDFT reads input as YAML into a dictionary, then extracts values:

```fortran
type(dictionary), pointer :: dict, input

call yaml_parse_from_file(dict, 'input.yaml')

! Extract with defaults
if ('dft' .in. dict) then
  hgrid = dict // 'dft' // 'hgrids'
end if
```

### Logging with YAML

All BigDFT output uses YAML formatting for machine-readable logs:

```fortran
call yaml_mapping_open('Ground State Energy')
  call yaml_map('Total Energy (Ha)', etot)
  call yaml_map('Converged', gnrm < gnrm_cv)
  call yaml_map('Iterations', iter)
call yaml_mapping_close()
```

### Typical Subroutine Pattern

```fortran
subroutine my_bigdft_routine(n, input_dict, result)
  use futile
  implicit none
  integer, intent(in) :: n
  type(dictionary), pointer, intent(in) :: input_dict
  real(f_double), intent(out) :: result
  !local
  real(f_double), dimension(:), allocatable :: work
  integer :: TCAT_WORK

  call f_routine(id='my_bigdft_routine')

  ! Timing
  call f_timing_category('Work', 'MyModule', 'Main work', TCAT_WORK)
  call f_profile(TCAT_WORK)

  ! Allocation
  work = f_malloc(n, id='work')

  ! Read parameters from input dictionary
  if ('threshold' .in. input_dict) then
    threshold = input_dict // 'threshold'
  else
    threshold = 1.d-4  ! default
  end if

  ! ... computation ...

  ! Cleanup
  call f_free(work)
  call f_profile_end(TCAT_WORK)
  call f_release_routine()
end subroutine
```

## Quick Reference

| Task | Code |
|------|------|
| Init library | `call f_lib_initialize()` |
| Finalize library | `call f_lib_finalize()` |
| Create dict | `call dict_init(d)` / `d => dict_new(...)` |
| Free dict | `call dict_free(d)` |
| Set value | `call set(d // 'key', value)` |
| Get value | `val = d // 'key'` |
| Key exists? | `if ('key' .in. d)` |
| Iterate | `it => dict_iter(d); do while(associated(it)); it => dict_next(it); end do` |
| Allocate | `arr = f_malloc(n, id='arr')` |
| Allocate+zero | `arr = f_malloc0(n, id='arr')` |
| Free | `call f_free(arr)` |
| Alloc pointer | `ptr = f_malloc_ptr(n, id='ptr')` |
| Free pointer | `call f_free_ptr(ptr)` |
| Profile routine | `call f_routine(id='name')` ... `call f_release_routine()` |
| Raise error | `if (f_err_raise(cond, 'msg', err_id=E)) return` |
| Try-catch | `call f_err_open_try()` ... `call f_err_close_try(exc)` |
| YAML output | `call yaml_map('key', value)` |
| YAML section | `call yaml_mapping_open('S')` ... `call yaml_mapping_close()` |
| YAML flow map | `call yaml_mapping_open('S', flow=.true.)` ... `call yaml_mapping_close()` |
| YAML flow seq | `call yaml_sequence_open('L', flow=.true.)` ... `call yaml_sequence_close()` |
| Parse YAML | `call yaml_parse_from_file(d, 'file.yaml')` |
| Timer | `t0 = f_time()` ... `elapsed = f_time() - t0` |
| Profile timing | `call f_profile(cat_id)` ... `call f_profile_end(cat_id)` |
| MPI allreduce | `call fmpi_allreduce(buf, op=FMPI_SUM)` |

## Maintaining Futile Implementations

The pitfalls above are illustrated by
[bigdft-suite !429](https://gitlab.com/l_sim/bigdft-suite/-/merge_requests/429),
reviewed at revision `3b10c6f263119127bf3074820672ffc95b215e47`. Check the
user's source revision before assuming those fixes are present; the MR was open
when this guidance was written.

- Separate unused-code cleanup from behavior changes. Preserve arguments required
  by public, C, MPI, and real/fake backend interfaces.
- When a routine has a corresponding `futile/fypp/` template, update the template
  and generated source together using the repository's generation workflow.
- When errors can be caught, define function results and output state on early
  returns; callers must still check errors before using those results.
- A complex-to-real copy must extract each element's real part. Passing complex
  storage directly to real `SCOPY`/`DCOPY` mixes real and imaginary components.

### Kind-Generic Tests and Coverage (bigdft-suite !471)

Futile's typed families (`f_memcpy`, `f_map_ptr`, `f_loc`, `compare`, ...) have
one specific per ABI kind and rank, generated by fypp. Their tests are
generated the same way, so every specific is exercised:

- A template `futile/fypp/<family>-kinds-check.fypp` holds each test body once,
  in plain Fortran, inside `#:for t in TEST_TYPES` (and `#:for r in TEST_RANKS`
  for arrays). Placeholders: `${t.decl}$` (`real(f_double)`, ...),
  `${t.of('i')}$` (a value of that type from an integer), `${t.id}$` (name
  suffix), `${r.dims(n)}$` and `${r.at('i')}$` (element `i` of an array of
  shape `(1,...,1,n)`). `$:BEGIN_TEST(t, r, 'what')` sets the label with type
  and rank and skips long double where it aliases double; `$:RUN_TESTS(...)`
  emits the `call run(...)` lines (`fypp/unittests-kinds.fypp`).
- `python3 fypp/generate-kind-tests.py` writes the checked-in
  `tests/flib/<family>_kinds_check.f90`; `--check` (CI job `fypp-check`)
  verifies it is current. FYPP is never a build dependency.
- Keep bodies readable: no `#:if` inside a body (`compare` absorbs type
  differences; a type-specific case is a hand-written test), and `use` the
  modules once at program level. gfortran re-reads a module for every scope
  that uses it: a hundred instances with local `use` took 108 s to compile
  instead of 10 s.
- Two kinds of generated tests. A behaviour test (`memcpy_kinds_check`)
  samples ranks 1, 2 and 7, with own bodies for rank 0 (scalar buffer starts,
  the F77 idiom) and zero-size shapes. A specifics test
  (`fypp/memcpy-specifics-check.fypp` -> `tests/flib/memcpy_specifics_<group>_check.f90`,
  one program per type group of `futile.TEST_GROUPS`) calls EVERY specific of
  the generic with every count form and every reachable rejection (for
  `f_memcpy`: the 33 array routes per type from `futile.test_rank_pairs()`,
  the scalar starts between all type pairs, strided arrays, negative and
  overflowing counts). Only then is the line coverage of the generated module
  a measure of the tests; sampling would leave most specifics uncovered by
  design (`f_memcpy`: 10% sampled, 17% all same-rank, 65% every specific,
  then the error branches).
- A branch that cannot fire for a type is left out by the library generator
  (`memcpy-body.fypp` emits the zero-width checks only for character), so it
  does not count as uncovered.
- Cost: `tests/flib/Makefile.am` compiles the generated tests with `-O0`
  (`KIND_TESTS_FCFLAGS`, appended after `FCFLAGS`); 440 `f_memcpy` tests
  compile in ~10 s with gfortran (155 s at `-O2`) and ~2 min with classic
  Flang (8 min at `-O2`), and run in under a second. Splitting by type group
  lets `make -j` compile them in parallel.
- Strided-array rejections must accept an exact copy instead: classic Flang
  and nvfortran copy a strided actual argument into a contiguous temporary.
  Restore a destination byte-wise (`f_memcpy_bytes` from a snapshot) before a
  byte comparison: assignment leaves the padding bytes of an 80-bit long
  double undefined.
- Compiler pitfalls seen in generated tests: nvfortran 25.9 segfaults on array
  constructors whose implied-do builds strings with `repeat` or `//`; classic
  Flang has no distinct long double (those instances SKIP).

Coverage: the futile `coverage` CI job builds with gfortran `--coverage`, runs
`make check` and publishes gcovr pages (one per source file, uncovered lines
highlighted) at https://futile.bigdft.org/coverage.html plus a Cobertura report
for merge request diffs; the badge is the `devel` line coverage. gcovr needs
`--include-internal-functions`: gfortran names module procedures
`__<module>_MOD_<name>`, which gcovr otherwise drops as compiler-generated,
losing all lines of included `.inc` files. Use the per-file pages to choose
which family needs a kind-generic test next.

For affected code, add regression coverage for omitted MPI options, multiple
ranks (including a nonzero root), and ownership/cleanup on every rank. For
conversions and allocation, exercise exact and undersized capacities, long-kind
values, signed/overflow/underflow cases, and malformed numeric strings. Run the
relevant serial/fake-MPI and real-MPI tests; use SimGrid checks when changing its
bindings or status handling. A reduction in compiler warnings alone does not
establish correctness.

## Unit Tests (f_unittests)

Contract tests that emit no YAML are written with `f_unittests` and listed in
the Automake `TESTS` of the test directory, run by `src/f_unit_test_driver.py`
(`LOG_DRIVER`), so CI reports one PASS/FAIL/SKIP per test. Tests that emit YAML
keep the reference comparison with tolerances.

```fortran
program my_check
  use f_precisions
  use f_unittests
  use wrapper_MPI
  use yaml_output, only: yaml_sequence_open, yaml_sequence_close
  implicit none
  type(mpi_environment) :: env
  call mpiinit()
  call f_lib_initialize()
  env = mpi_environment_comm()
  if (env%iproc == 0) call yaml_sequence_open("my contracts")
  call run(copies_keep_canaries)
  if (env%iproc == 0) call yaml_sequence_close()
  if (env%iproc == 0) then
     call f_lib_finalize()
  else
     call f_lib_finalize_noreport()
  end if
  call release_mpi_environment(env)
  call mpifinalize()
contains
  subroutine copies_keep_canaries(test)
    character(len=*), intent(out) :: test
    real(f_double), dimension(8) :: src, dst, expected
    integer :: i
    test = "f_memcpy keeps payload and canaries"   ! label shown in the report
    src = [(real(i, f_double), i = 1, 8)]
    dst = -1.0_f_double; expected = -1.0_f_double
    expected(:3) = src(2:4)
    call f_memcpy(src=src(2), dest=dst(:3))
    call compare(dst, expected, "count inferred from the destination")
  end subroutine
end program
```

- `compare(val, expected, label[, tol])` has a specific for every ABI kind
  (integers, reals, complexes, logicals, character, long double where the
  compiler has it), scalars and ranks 1-7; `tol` exists for real and complex.
  A failure reports "N of M elements differ, first at [i,j]: expected X, value
  Y, maximum difference D". Compare in the data's own kind; do not convert.
- `verify(condition, label)` for other checks; `skip(reason)` then `return`
  when a test cannot run on this compiler; `expectFailure(reason)` for known
  failures. Every check runs: a test is not stopped by its first failure.
- To test an error path: `call f_err_open_try()`, the call, then
  `f_err_check(err_name='ERR_...')` and `f_err_close_try(errors)`.

## Compiling Against Futile

After building BigDFT (or just futile), use pkg-config:

```bash
source <build-dir>/install/bin/bigdftvars.sh

# Compile a standalone program
mpifort -o myprogram myprogram.f90 \
  -I$(pkg-config --variable=includedir futile) \
  $(pkg-config --cflags --libs futile)
```

The `includedir` flag is needed because `futile.mod` is in `<prefix>/include/` while pkg-config's `--cflags` points to `<prefix>/include/futile/` (which contains C headers). Both include paths are required.

For a Makefile:

```makefile
FC = mpifort
INCDIR = $(shell pkg-config --variable=includedir futile)
FCFLAGS = -O2 -fopenmp -I$(INCDIR) $(shell pkg-config --cflags futile)
LDFLAGS = $(shell pkg-config --libs futile)

%: %.f90
	$(FC) $(FCFLAGS) -o $@ $< $(LDFLAGS)
```
