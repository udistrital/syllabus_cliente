import { Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Subject, takeUntil } from 'rxjs';
// @ts-ignore
import Swal from 'sweetalert2/dist/sweetalert2';
import * as moment from 'moment';
import { FlujoService } from '../services/flujo.service';
import { AsignarRequest, AsignarPropuestaRequest } from 'src/app/@core/models/flujo';

export interface AsignarDocenteData {
  documento?: string;
  mode?: 'asignar' | 'reasignar';
  code?: string;
  syllabus_code?: string;
  espacio_academico_id?: number;
  proyecto_curricular_ids?: number[];
  plan_estudios_ids?: number[];
  // Modo propuesta pre-flujo: asigna la propuesta indicada (por _id) a un
  // docente, sin crear versión ni estado.
  propuestaId?: string;
}

@Component({
  selector: 'app-asignar-docente',
  templateUrl: './asignar-docente.component.html',
  styleUrls: ['./asignar-docente.component.scss'],
})
export class AsignarDocenteComponent implements OnInit, OnDestroy {
  form: FormGroup;
  docenteNombre = '';
  buscando = false;
  asignando = false;
  docenteValidado = false;
  private documentoValidado = '';
  private destroy$ = new Subject<void>();
  maxDate: Date = moment().add(1, 'years').toDate();

  constructor(
    private _formBuilder: FormBuilder,
    private flujoService: FlujoService,
    public dialogRef: MatDialogRef<AsignarDocenteComponent>,
    @Inject(MAT_DIALOG_DATA) public data: AsignarDocenteData
  ) {}

  ngOnInit(): void {
    this.form = this._formBuilder.group({
      documento_docente: ['', [Validators.required]],
      fecha_limite: ['', [Validators.required]],
      observacion: [''],
    });

    this.form.get('documento_docente')?.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.limpiarDocenteValidado());
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get puedeAsignar(): boolean {
    return this.docenteValidado && this.documentoActual === this.documentoValidado;
  }

  private get documentoActual(): string {
    return (this.form.get('documento_docente')?.value || '').toString().trim();
  }

  get esSyllabusExistente(): boolean {
    return !!this.data.syllabus_code;
  }

  get esPropuesta(): boolean {
    return !!this.data.propuestaId;
  }

  get esReasignacion(): boolean {
    return this.data.mode === 'reasignar' && !!this.data.code;
  }

  get titulo(): string {
    if (this.esReasignacion) {
      return 'Reasignar docente de la propuesta';
    }
    if (this.esPropuesta) {
      return 'Asignar propuesta a docente';
    }
    return this.esSyllabusExistente ? 'Asignar edición del Syllabus' : 'Asignar creación del Syllabus';
  }

  buscarDocente(): void {
    const documento = this.documentoActual;
    if (!documento) {
      Swal.fire({ icon: 'warning', title: 'Ingrese el documento del docente' });
      return;
    }
    this.buscando = true;
    this.flujoService.buscarDocente(documento).subscribe({
      next: (res: any) => {
        this.buscando = false;
        if (this.documentoActual !== documento) {
          return;
        }
        if (res && res.Success && res.Data) {
          this.docenteNombre =
            res.Data.NombreCompleto || res.Data.nombre || 'Docente encontrado';
          this.documentoValidado = documento;
          this.docenteValidado = true;
        } else {
          this.limpiarDocenteValidado();
          Swal.fire({
            icon: 'warning',
            title: 'Docente no encontrado',
            text: (res && res.Message) || 'No se encontró un tercero con ese documento.',
          });
        }
      },
      error: (err) => {
        this.buscando = false;
        if (this.documentoActual !== documento) {
          return;
        }
        this.limpiarDocenteValidado();
        const noEncontrado = err?.status === 404 || err?.status === 400;
        Swal.fire({
          icon: noEncontrado ? 'warning' : 'error',
          title: noEncontrado ? 'Docente no encontrado' : 'Error consultando el docente',
          text: this.mensajeError(err),
        });
      },
    });
  }

  asignar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (!this.puedeAsignar) {
      Swal.fire({
        icon: 'warning',
        title: 'Debe buscar y validar el docente antes de asignar',
      });
      return;
    }
    const fecha = this.form.get('fecha_limite')?.value;

    // Modo propuesta pre-flujo: asigna la propuesta existente sin crear
    // versión ni estado (bloque "asignacion", fuera del flujo oficial).
    if (this.esPropuesta) {
      const payloadPropuesta: AsignarPropuestaRequest = {
        documento: this.data.documento,
        documento_docente: this.documentoActual,
        fecha_limite: moment(fecha).format('YYYY-MM-DD'),
        observacion: this.form.get('observacion')?.value,
      };
      this.asignando = true;
      this.flujoService.asignarPropuesta(this.data.propuestaId!, payloadPropuesta).subscribe({
        next: (res: any) => {
          this.asignando = false;
          if (res && res.Success) {
            Swal.fire({ icon: 'success', title: 'Propuesta asignada al docente' });
            this.dialogRef.close(true);
          } else {
            Swal.fire({
              icon: 'error',
              title: 'No se pudo asignar la propuesta',
              text: (res && res.Message) || 'Intente nuevamente.',
            });
          }
        },
        error: (err) => {
          this.asignando = false;
          const yaAsignada = err?.status === 409;
          Swal.fire({
            icon: yaAsignada ? 'warning' : 'error',
            title: yaAsignada
              ? 'La propuesta ya tiene docente asignado'
              : 'No se pudo asignar la propuesta',
            text: this.mensajeError(err),
          });
        },
      });
      return;
    }

    const payload: AsignarRequest = {
      documento: this.data.documento,
      documento_docente: this.form.get('documento_docente')?.value,
      fecha_limite: moment(fecha).format('YYYY-MM-DD'),
      observacion: this.form.get('observacion')?.value,
    };

    if (this.esReasignacion) {
      this.asignando = true;
      this.flujoService.reasignar(this.data.code!, payload).subscribe({
        next: (res: any) => {
          this.asignando = false;
          if (res && res.Success) {
            Swal.fire({ icon: 'success', title: 'Propuesta reasignada al docente' });
            this.dialogRef.close(true);
          } else {
            Swal.fire({
              icon: 'error',
              title: 'No se pudo reasignar',
              text: (res && res.Message) || 'Intente nuevamente.',
            });
          }
        },
        error: (err) => {
          this.asignando = false;
          Swal.fire({
            icon: 'error',
            title: 'No se pudo reasignar',
            text: this.mensajeError(err),
          });
        },
      });
      return;
    }

    if (this.data.syllabus_code) {
      payload.syllabus_code = this.data.syllabus_code;
    } else {
      payload.espacio_academico_id = this.data.espacio_academico_id;
      payload.proyecto_curricular_ids = this.data.proyecto_curricular_ids;
      payload.plan_estudios_ids = this.data.plan_estudios_ids;
    }

    this.asignando = true;
    this.flujoService.asignar(payload).subscribe({
      next: (res: any) => {
        this.asignando = false;
        if (res && res.Success) {
          Swal.fire({ icon: 'success', title: 'Syllabus asignado al docente' });
          this.dialogRef.close(true);
        } else {
          Swal.fire({
            icon: 'error',
            title: 'No se pudo asignar',
            text: (res && res.Message) || 'Intente nuevamente.',
          });
        }
      },
      error: (err) => {
        this.asignando = false;
        Swal.fire({
          icon: 'error',
          title: 'No se pudo asignar',
          text: this.mensajeError(err),
        });
      },
    });
  }

  private limpiarDocenteValidado(): void {
    this.docenteNombre = '';
    this.docenteValidado = false;
    this.documentoValidado = '';
  }

  private mensajeError(err: any): string {
    return err?.error?.Message || err?.message || 'Intente nuevamente.';
  }

  cancelar(): void {
    this.dialogRef.close(false);
  }
}
