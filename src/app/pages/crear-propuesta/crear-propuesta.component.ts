import { Component, Inject, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
// @ts-ignore
import Swal from 'sweetalert2/dist/sweetalert2';
import { FlujoService } from '../services/flujo.service';
import { CrearPropuestaRequest } from 'src/app/@core/models/flujo';
import { EmptySpaceValidator } from 'src/app/@core/validators/emptyValue.validator';

export interface CrearPropuestaData {
  documento?: string;
  proyecto_curricular_ids?: number[];
  plan_estudios_ids?: number[];
}

@Component({
  selector: 'app-crear-propuesta',
  templateUrl: './crear-propuesta.component.html',
  styleUrls: ['./crear-propuesta.component.scss'],
})
export class CrearPropuestaComponent implements OnInit {
  form: FormGroup;
  creando = false;

  constructor(
    private _formBuilder: FormBuilder,
    private flujoService: FlujoService,
    public dialogRef: MatDialogRef<CrearPropuestaComponent>,
    @Inject(MAT_DIALOG_DATA) public data: CrearPropuestaData
  ) {}

  ngOnInit(): void {
    // Caracterización manual del espacio (equivale a la tabla que llena
    // Académica en los syllabus oficiales). Sin asignación: el coordinador
    // decide desde el listado si la edita él o la asigna a un docente.
    this.form = this._formBuilder.group({
      propuesta_nombre: [
        '',
        [Validators.required, EmptySpaceValidator.noEmptySpaceAllowed],
      ],
      propuesta_creditos: [null, [Validators.required, Validators.min(1)]],
      propuesta_htd: [null, [Validators.required, Validators.min(0)]],
      propuesta_htc: [null, [Validators.required, Validators.min(0)]],
      propuesta_hta: [null, [Validators.required, Validators.min(0)]],
      propuesta_tipo: ['ASIGNATURA', [Validators.required]],
      propuesta_clasificacion: [
        '',
        [Validators.required, EmptySpaceValidator.noEmptySpaceAllowed],
      ],
      propuesta_area_formacion: [
        '',
        [Validators.required, EmptySpaceValidator.noEmptySpaceAllowed],
      ],
      propuesta_modalidad: [
        '',
        [Validators.required, EmptySpaceValidator.noEmptySpaceAllowed],
      ],
      propuesta_caracter: [
        '',
        [Validators.required, EmptySpaceValidator.noEmptySpaceAllowed],
      ],
    });
  }

  private mensajeError(err: any): string {
    return (
      err?.error?.Message ||
      err?.message ||
      'Intente nuevamente en unos minutos.'
    );
  }

  crear(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const payload: CrearPropuestaRequest = {
      documento: this.data.documento,
      propuesta_nombre: (this.form.get('propuesta_nombre')?.value || '').toString().trim(),
      propuesta_creditos: Number(this.form.get('propuesta_creditos')?.value),
      propuesta_htd: Number(this.form.get('propuesta_htd')?.value),
      propuesta_htc: Number(this.form.get('propuesta_htc')?.value),
      propuesta_hta: Number(this.form.get('propuesta_hta')?.value),
      propuesta_tipo: this.form.get('propuesta_tipo')?.value || 'ASIGNATURA',
      propuesta_clasificacion: (this.form.get('propuesta_clasificacion')?.value || '').toString().trim(),
      propuesta_area_formacion: (this.form.get('propuesta_area_formacion')?.value || '').toString().trim(),
      propuesta_modalidad: (this.form.get('propuesta_modalidad')?.value || '').toString().trim(),
      propuesta_caracter: (this.form.get('propuesta_caracter')?.value || '').toString().trim(),
      proyecto_curricular_ids: this.data.proyecto_curricular_ids || [],
      plan_estudios_ids: this.data.plan_estudios_ids || [],
    };

    this.creando = true;
    this.flujoService.crearPropuesta(payload).subscribe({
      next: (res: any) => {
        this.creando = false;
        if (res && res.Success) {
          Swal.fire({
            icon: 'success',
            title: 'Propuesta creada',
            text: 'Puede editarla o asignarla a un docente desde el listado de propuestas.',
          });
          this.dialogRef.close(true);
        } else {
          Swal.fire({
            icon: 'error',
            title: 'No se pudo crear la propuesta',
            text: (res && res.Message) || 'Intente nuevamente.',
          });
        }
      },
      error: (err) => {
        this.creando = false;
        const duplicado = err?.status === 409;
        Swal.fire({
          icon: duplicado ? 'warning' : 'error',
          title: duplicado ? 'Ya existe una propuesta con ese nombre' : 'No se pudo crear la propuesta',
          text: this.mensajeError(err),
        });
      },
    });
  }

  cancelar(): void {
    this.dialogRef.close(false);
  }
}
