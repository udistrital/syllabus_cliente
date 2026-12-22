import { Component, AfterViewInit, OnInit, ViewChild } from '@angular/core';
import { MatTableDataSource } from '@angular/material/table';
import { MatSort } from '@angular/material/sort';
import { EspacioAcademico, EspacioConSyllabus } from 'src/app/@core/models/espacioAcademico';
import { PlanEstudio } from 'src/app/@core/models/planEstudio';
import { ProyectoAcademico } from 'src/app/@core/models/proyectoAcademico';
import { SyllabusService } from '../services/syllabus.service';
import { Router } from '@angular/router';
import { RequestManager } from '../services/requestManager';
import { environment } from '../../../environments/environment';
import { Syllabus } from '../../@core/models/syllabus';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject } from 'rxjs';
import { VersionesSyllabusComponent } from '../versiones-syllabus/versiones-syllabus.component';
import { VisualizarSyllabusComponent } from '../visualizar-syllabus/visualizar-syllabus.component';
import { AsignarDocenteComponent } from '../asignar-docente/asignar-docente.component';
import { FlujoService } from '../services/flujo.service';
import { UserService } from '../services/userService';
import { CrearPropuestaComponent } from '../crear-propuesta/crear-propuesta.component';
import { estadoLabel, fechaCorta } from 'src/app/@core/utils/flujo.helpers';
// @ts-ignore
import Swal from 'sweetalert2/dist/sweetalert2';

@Component({
  selector: 'app-listar-syllabus',
  templateUrl: './listar-syllabus.component.html',
  styleUrls: ['./listar-syllabus.component.scss'],
})
export class ListarSyllabusComponent implements OnInit {
  displayedColumns: string[] = [
    'version',
    'proyecto',
    'plan_estudios',
    'semestre',
    'espacio_academico',
    'asignacion',
    'acciones_buttons',
  ];
  displayedHeaders: string[] = ['resultadosConsulta', 'acciones'];
  dataSource = new MatTableDataSource<SyllabusInterface>();
  syllabus: Syllabus[] = [];
  syllabusData: SyllabusInterface[];
  canEdit: boolean;
  // La vista global (asesoría/vicerrectoría) puede consultar las propuestas
  // aunque no tenga permisos de edición.
  vistaGlobal: boolean = false;
  puedeVerPropuestas: boolean = false;
  Proyecto!: ProyectoAcademico;
  PlanEstudio!: PlanEstudio;
  EspacioAcademico!: EspacioAcademico;
  Syllabus: Syllabus;
  SyllabusLoad: boolean;
  hasSyllabusByProjectPlan: boolean;
  asignacionesPorCodigo = new Map<string, Syllabus>();

  // Listado de espacios académicos del plan de estudios con el indicador de
  // si el espacio ya tiene syllabus registrado.
  espacios: EspacioConSyllabus[] = [];
  espaciosDataSource = new MatTableDataSource<EspacioConSyllabus>();
  columnasEspacios: string[] = ['semestre', 'espacio', 'estado_syllabus'];
  filtroEspacios: string = '';
  espacioSeleccionado: boolean = false;
  cargandoEspacios: boolean = false;

  // Conecta el ordenamiento cada vez que la tabla de espacios se crea en el
  // DOM: la tabla se destruye y se crea por el *ngIf de selección de espacio,
  // por lo que no basta con asignar el sort una sola vez en AfterViewInit.
  @ViewChild(MatSort)
  set sortEspacios(sort: MatSort | undefined) {
    if (!sort) {
      return;
    }
    const nombreEspacio = (item: EspacioConSyllabus) =>
      item.espacio?.asi_nombre || '';
    // Semestre en orden numérico (evita que "10" quede antes que "2"); los
    // empates se desempatan alfabéticamente. El espacio se ordena con locale
    // en español para que tildes y ñ no alteren el orden alfabético.
    this.espaciosDataSource.sortData = (
      items: EspacioConSyllabus[],
      s: MatSort
    ) => {
      const dir = s.direction === 'desc' ? -1 : 1;
      return items.slice().sort((a, b) => {
        if (s.active === 'semestre') {
          const cmp =
            (Number(a.espacio?.pen_sem) || 0) - (Number(b.espacio?.pen_sem) || 0);
          if (cmp !== 0) {
            return dir * cmp;
          }
          return nombreEspacio(a).localeCompare(nombreEspacio(b), 'es');
        }
        if (s.active === 'espacio') {
          return dir * nombreEspacio(a).localeCompare(nombreEspacio(b), 'es');
        }
        return 0;
      });
    };
    this.espaciosDataSource.sort = sort;
  }

  // Propuestas de syllabus del programa: documentos para espacios académicos
  // que todavía no existen en Académica.
  propuestas: Syllabus[] = [];
  cargandoPropuestas: boolean = false;
  propuestasCargadas: boolean = false;
  codigoProyectoPropuestas?: string;
  private propuestasRequestId = 0;
  columnasPropuestas: string[] = ['nombre', 'creditos', 'asignada', 'fecha', 'acciones'];

  readonly estadoLabel = estadoLabel;
  readonly fechaCorta = fechaCorta;

  constructor(
    private router: Router,
    private syllabusService: SyllabusService,
    private request: RequestManager,
    private flujoService: FlujoService,
    private userService: UserService,
    public dialog: MatDialog
  ) {}

  ngOnInit(): void {
    this.SyllabusLoad = false;
    // Se calcula una sola vez: esVistaGlobal() lee y parsea la sesión.
    this.vistaGlobal = this.userService.esVistaGlobal();
    this.syllabusService.proyectoAcademico$.subscribe((proyectoAcademico) => {
      this.Proyecto = proyectoAcademico;
      // Al cambiar de programa se descartan las propuestas del programa anterior.
      this.propuestasRequestId++;
      this.propuestas = [];
      this.cargandoPropuestas = false;
      this.propuestasCargadas = false;
      this.codigoProyectoPropuestas = undefined;
    });
    this.syllabusService.planEstudios$.subscribe((planEstudio) => {
      this.PlanEstudio = planEstudio;
      const codigoProyecto = planEstudio?.pen_cra_cod;
      // La propuesta pertenece al programa: cambiar de plan dentro del mismo
      // programa no invalida la lista ni requiere otra llamada al CRUD.
      if (codigoProyecto !== this.codigoProyectoPropuestas) {
        this.propuestasRequestId++;
        this.propuestas = [];
        this.cargandoPropuestas = false;
        this.propuestasCargadas = false;
      }
    });
    this.syllabusService.espaciosConSyllabus$.subscribe((listado) => {
      this.espacios = listado.espacios;
      this.cargandoEspacios = listado.cargando;
      this.aplicarFiltroEspacios();
    });
    this.syllabusService.espacioAcademico$.subscribe((espacioAcademico) => {
      this.EspacioAcademico = espacioAcademico;
      if (!espacioAcademico || !espacioAcademico.asi_cod) {
        // Sin espacio seleccionado: se colapsa la tabla de resultados y se
        // vuelve a mostrar el listado de espacios. No se consulta el CRUD.
        this.espacioSeleccionado = false;
        this.limpiarTablaResultados();
        return;
      }
      this.espacioSeleccionado = true;
      this.SyllabusLoad = false;
      this.scrollTablaResultados();
      this.changeDataTableSyllabus();
    });
    this.syllabusService.rolwithEdit$.subscribe((canEdit) => {
      this.canEdit = canEdit;
      this.puedeVerPropuestas = canEdit || this.vistaGlobal;
    });
  }

  changeDataTableSyllabus() {
    this.hasSyllabusByProjectPlan = false;
    this.asignacionesPorCodigo.clear();

    // 1) Propuestas (borradores) del espacio para saber si hay asignación a docente
    const queryBorradores = encodeURIComponent(
      `espacio_academico_id:${this.EspacioAcademico.asi_cod},` +
        `estado:asignado|en_revision|rechazado|expirado,activo:true`
    );
    this.request
      .get(environment.SYLLABUS_CRUD, `syllabus?query=${queryBorradores}&limit=50`)
      .subscribe({
        next: (dataAsignaciones) => {
          const lista: Syllabus[] =
            dataAsignaciones && dataAsignaciones.Data ? dataAsignaciones.Data : [];
          lista.forEach((borrador) => {
            if (borrador.syllabus_code) {
              this.asignacionesPorCodigo.set(borrador.syllabus_code, borrador);
            }
          });
          // RequestManager no completa (header$ es un BehaviorSubject), por eso
          // el encadenamiento va en next, no en complete.
          this.cargarActivos();
        },
        error: () => this.cargarActivos(),
      });
  }

  /**
   * Selecciona un espacio del listado: replica el comportamiento del anterior
   * selector de espacio académico.
   */
  seleccionarEspacio(espacio: EspacioAcademico) {
    this.syllabusService.setEspacioAcademico(espacio);
  }

  /**
   * Crea una propuesta de syllabus para un espacio académico que todavía no
   * existe: solo la caracterización básica del espacio. La asignación a un
   * docente se decide después desde el listado de propuestas.
   */
  crearPropuesta(): void {
    const dialogRef = this.dialog.open(CrearPropuestaComponent, {
      width: '560px',
      maxWidth: '94vw',
      panelClass: 'sga-modal-panel',
      data: {
        documento: this.flujoService.getDocumento(),
        proyecto_curricular_ids: [Number(this.PlanEstudio?.pen_cra_cod)],
        plan_estudios_ids: [Number(this.PlanEstudio?.pen_nro)],
      },
    });
    dialogRef.afterClosed().subscribe((creada) => {
      if (creada) {
        this.cargarPropuestas();
      }
    });
  }

  /**
   * Asigna una propuesta existente a un docente (pre-flujo): mismo diálogo e
   * ícono que el flujo oficial, pero sin crear versión ni estado.
   */
  asignarDocentePropuesta(propuesta: any): void {
    const dialogRef = this.dialog.open(AsignarDocenteComponent, {
      width: '560px',
      maxWidth: '94vw',
      panelClass: 'sga-modal-panel',
      data: {
        documento: this.flujoService.getDocumento(),
        propuestaId: propuesta._id,
      },
    });
    dialogRef.afterClosed().subscribe((asignada) => {
      if (asignada) {
        this.cargarPropuestas();
      }
    });
  }

  /**
   * Carga las propuestas del programa actual para que el coordinador pueda
   * retomarlas o ver su PDF. La consulta usa el código del proyecto curricular
   * (codigo_proyecto), que es el mismo valor con el que se registra el syllabus
   * en proyecto_curricular_ids, y no el id de Oikos.
   */
  cargarPropuestas(): void {
    const codigoProyecto = this.PlanEstudio?.pen_cra_cod;

    if (!codigoProyecto) {
      this.propuestas = [];
      return;
    }

    this.cargandoPropuestas = true;
    const requestId = ++this.propuestasRequestId;
    const query = encodeURIComponent(
      `proyecto_curricular_id:${codigoProyecto},es_propuesta:true`
    );
    this.request
      .get(environment.SYLLABUS_CRUD, `syllabus?query=${query}&limit=50`)
      .subscribe({
        next: (data: any) => {
          // Ignora respuestas tardías si el usuario cambió de programa mientras
          // la consulta estaba en curso.
          if (requestId !== this.propuestasRequestId ||
              this.PlanEstudio?.pen_cra_cod !== codigoProyecto) {
            return;
          }
          this.propuestas = data && data.Data ? data.Data : [];
          this.propuestasCargadas = true;
          this.codigoProyectoPropuestas = codigoProyecto;
          this.cargandoPropuestas = false;
        },
        error: () => {
          if (requestId !== this.propuestasRequestId) {
            return;
          }
          this.propuestas = [];
          this.cargandoPropuestas = false;
        },
      });
  }

  /**
   * Abre la propuesta en el editor para continuar su diligenciamiento.
   */
  abrirPropuesta(propuesta: Syllabus): void {
    this.syllabusService.setModoPropuesta(true);
    this.syllabusService.setisNew(false);
    this.syllabusService.setSyllabus(propuesta);
    this.router.navigate(['/crear_syllabus'], { skipLocationChange: true });
  }

  /**
   * Muestra el PDF de la propuesta en el visor existente.
   */
  verPdfPropuesta(propuesta: Syllabus): void {
    this.syllabusService.setSyllabus(propuesta);
    const dialogRef = this.dialog.open(VisualizarSyllabusComponent, {
      width: '80vw',
      height: '90vh',
      maxWidth: '96vw',
      maxHeight: '94vh',
      panelClass: 'sga-modal-panel',
    });
    dialogRef.componentInstance.Syllabus = propuesta;
  }

  /**
   * Regresa al listado de espacios del plan limpiando el filtro de espacio
   * académico. No vuelve a consultar el CRUD de syllabus.
   */
  volverAEspacios() {
    this.syllabusService.setEspacioAcademico(new EspacioAcademico());
    // El listado de espacios se vuelve a renderizar después del cambio de estado.
    setTimeout(() => this.scrollTablaEspacios());
  }

  /**
   * Filtra el listado de espacios por nombre o periodo.
   */
  aplicarFiltroEspacios() {
    const filtro = (this.filtroEspacios || '').trim().toLowerCase();
    const espacios = filtro
      ? this.espacios.filter(
          (item) =>
            (item.espacio.asi_nombre || '').toLowerCase().includes(filtro) ||
            (item.espacio.pen_sem || '').toLowerCase().includes(filtro)
        )
      : this.espacios;
    this.espaciosDataSource.data = espacios;
  }

  private limpiarTablaResultados() {
    this.syllabus = [];
    this.syllabusData = [];
    this.dataSource.data = [];
    this.hasSyllabusByProjectPlan = false;
    this.asignacionesPorCodigo.clear();
    this.SyllabusLoad = false;
  }

  private cargarActivos() {
    this.request
      .get(
        environment.SYLLABUS_CRUD,
        `syllabus?query=espacio_academico_id:${this.EspacioAcademico.asi_cod},syllabus_actual:true,activo:true`
      )
      .subscribe({
        next: (dataSyllabus) => {
          if (dataSyllabus) {
            //console.log(dataSyllabus);
            this.syllabus = dataSyllabus.Data;
            this.SyllabusLoad = true;
            if (this.syllabus.length == 0) {
              this.syllabusData = [];
              this.dataSource.data = this.syllabusData;
              const asignadas = this.asignacionesDelContexto();
              Swal.fire({
                icon: 'warning',
                title: 'Sin syllabus',
                text:
                  asignadas.length > 0
                    ? 'No hay una versión activa, pero existe una propuesta asignada a un docente (en edición o revisión).'
                    : 'No se encontraron syllabus para este espacio académico.',
              }).then(() => {
                this.scrollToTable();
              });
            } else {
              this.filterSyllabusByProjectPlan();
              if (this.hasSyllabusByProjectPlan) {
                this.formatDataSyllabusForTable();
              } else {
                Swal.fire({
                  icon: 'warning',
                  title:
                    'El Programa académico o Plan de estudios no tiene syllabus asignado',
                  text: 'El espacio académico tiene Syllabus, asignelo al programa y/o plan de estudios.',
                });
                this.formatDataSyllabusForTable();
              }
              this.scrollToTable();
            }
            //this.scrollTablaResultados();
          }
        },
        error: () => {
          Swal.fire({
            icon: 'error',
            title: 'Error',
            text: 'Error al traer los syllabus',
          });
        },
        complete: () => {},
      });
  }

  // Propuestas borrador del contexto (proyecto/plan) actual
  asignacionesDelContexto(): Syllabus[] {
    const pen_cra_cod = Number(this.PlanEstudio?.pen_cra_cod);
    const pen_nro = Number(this.PlanEstudio?.pen_nro);
    const resultado: Syllabus[] = [];
    this.asignacionesPorCodigo.forEach((borrador) => {
      const proyectos = borrador.proyecto_curricular_ids || [];
      const planes = borrador.plan_estudios_ids || [];
      if (proyectos.includes(pen_cra_cod) && planes.includes(pen_nro)) {
        resultado.push(borrador);
      }
    });
    return resultado;
  }

  mensajeAsignacionContexto(): string {
    const asignadas = this.asignacionesDelContexto();
    if (asignadas.length === 0) {
      return '';
    }
    const asignada = asignadas[0];
    return (
      'Existe una propuesta asignada a un docente (' +
      estadoLabel(asignada.estado || '') +
      '). Docente: ' +
      (asignada.flujo?.asignado_a_documento || 'N/D') +
      '.'
    );
  }

  filterSyllabusByProjectPlan() {
    const pen_cra_cod: number = Number(this.PlanEstudio.pen_cra_cod);
    const pen_nro: number = Number(this.PlanEstudio.pen_nro);
    //console.log('pen_cra_cod', pen_cra_cod);
    //console.log('pen_nro', pen_nro);

    let filteredSyllabus: Syllabus[] = [];
    let proyecto_ids;
    let plan_ids;
    this.syllabus.forEach((value) => {
      //console.log(value);
      proyecto_ids = value.proyecto_curricular_ids;
      plan_ids = value.plan_estudios_ids;
      if (
        proyecto_ids != undefined &&
        plan_ids != undefined &&
        proyecto_ids.includes(pen_cra_cod) &&
        plan_ids.includes(pen_nro)
      ) {
        filteredSyllabus.push(value);
      }
    });

    if (filteredSyllabus.length == 0) {
      this.hasSyllabusByProjectPlan = false;
    } else {
      this.hasSyllabusByProjectPlan = true;
      this.syllabus = filteredSyllabus;
    }
  }

  formatDataSyllabusForTable() {
    this.syllabusData = [];
    this.syllabus.forEach((value, index) => {
      const borrador = this.asignacionesPorCodigo.get(value.syllabus_code);
      this.syllabusData.push({
        version: value.version.toString(),
        proyecto: this.Proyecto.Nombre,
        plan_estudios: `${this.PlanEstudio.cra_nombre} - ${this.PlanEstudio.pen_nro}`,
        semestre: this.EspacioAcademico.pen_sem,
        espacio_academico: this.EspacioAcademico.asi_nombre,
        asignado: !!borrador,
        estadoAsignacion: borrador?.estado,
        docenteAsignado: borrador?.flujo?.asignado_a_documento,
        fechaLimiteAsignacion: borrador?.flujo?.fecha_limite,
      });
    });
    this.dataSource.data = this.syllabusData;
    this.scrollTablaResultados();
  }

  openSyllabusVersion(row: number) {
    try {
      const dialogRef = this.dialog.open(VersionesSyllabusComponent, {
        width: '80vw',
        maxWidth: '94vw',
        maxHeight: '90vh',
        panelClass: 'sga-modal-panel',
      });
      this.Syllabus = this.syllabus[row];
      this.syllabusService.setSyllabus(this.Syllabus);
      dialogRef.afterClosed().subscribe((result) => {
        //console.log(`Dialog result: ${result}`);
      });
    } catch (error) {
      //console.log(error);
    }
  }

  openSyllabusVisualizarSyllabusDocument(row: number) {
    try {
      // Abrir el diálogo para visualizar el Syllabus
      const dialogRefViewDocument = this.dialog.open(
        VisualizarSyllabusComponent,
        {
          width: '80vw',
          height: '90vh',
          maxWidth: '96vw',
          maxHeight: '94vh',
          panelClass: 'sga-modal-panel',
        }
      );

      // Pasar datos al componente del diálogo
      dialogRefViewDocument.componentInstance.Syllabus = this.syllabus[row];

      // Suscribirse al evento afterClosed del diálogo
      dialogRefViewDocument.afterClosed().subscribe((result) => {
        // Cerrar Swal de carga cuando el diálogo se cierre
        Swal.close();

        // Manejar casos en los que el syllabus no está asignado
        if (!this.hasSyllabusByProjectPlan) {
          Swal.fire({
            icon: 'warning',
            title: 'Syllabus no asignado',
            text:
              'No se encuentra un syllabus asignado al espacio académico ' +
              (this.EspacioAcademico?.asi_nombre || 'especificado') +
              ' en el plan de estudios número ' +
              (this.PlanEstudio?.pen_nro || 'especificado') +
              ' del proyecto académico ' +
              (this.Proyecto?.Nombre || 'especificado') +
              '.',
          });
        }
      });
    } catch (error) {
      console.error(error);
      // Cerrar Swal en caso de error
      Swal.close();
    }
  }

  scrollTablaResultados() {
    const tablaResultados = document.getElementById('tablaResultados');
    tablaResultados?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }

  scrollFormBuscar() {
    const formBusqueda = document.getElementById('formBusqueda');
    formBusqueda?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  scrollTablaEspacios() {
    const tablaEspacios = document.getElementById('tablaEspacios');
    tablaEspacios?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  scrollToTable() {
    const formBusqueda = document.getElementById('tablaResultados');
    formBusqueda?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  FormCrearSyllabus(event: Event) {
    if (this.syllabus.length == 0 && this.canEdit) {
      event.preventDefault();
      const formBusqueda = document.getElementById('workspace');
      formBusqueda?.scrollIntoView({ behavior: 'instant', block: 'center' });
      this.syllabusService.setisNew(true);
      this.router.navigate(['/crear_syllabus'], { skipLocationChange: true });
    } else {
    }
  }

  validateMultipleOwnerSyllabus() {
    let pen_cra_cod = Number(this.PlanEstudio.pen_cra_cod);
    let pen_nro = Number(this.PlanEstudio.pen_nro);
    if (
      this.Syllabus.proyecto_curricular_ids == undefined ||
      this.Syllabus.proyecto_curricular_ids.length == 0
    ) {
      return false;
    } else if (
      this.Syllabus.proyecto_curricular_ids.includes(pen_cra_cod) &&
      this.Syllabus.proyecto_curricular_ids.length == 1
    ) {
      return false;
    }

    if (
      this.Syllabus.plan_estudios_ids == undefined ||
      this.Syllabus.plan_estudios_ids.length == 0
    ) {
      return false;
    } else if (
      this.Syllabus.plan_estudios_ids.includes(pen_nro) &&
      this.Syllabus.plan_estudios_ids.length == 1
    ) {
      return false;
    }
    return true;
  }

  updateVersionSyllabus(syllabus: any) {
    Swal.fire({
      title: 'Editando Syllabus',
      html: `Por favor espere`,
      showConfirmButton: false,
      allowOutsideClick: false,
      willOpen: () => {
        Swal.showLoading();
      },
    });

    this.request
      .put(environment.SYLLABUS_CRUD, 'syllabus', syllabus, syllabus._id)
      .subscribe({
        next: (respuesta: any) => {
          //console.log(respuesta);
          Swal.close();
          Swal.fire({
            icon: 'success',
            title: 'Edición exitosa',
          });
          this.changeDataTableSyllabus();
          this.router.navigate(['/buscar_syllabus'], {
            skipLocationChange: true,
          });
        },
        error: (error) => {
          Swal.close();
          Swal.fire({
            icon: 'error',
            title: 'Error',
            text: 'Fallo la edición del syllabus',
          });
        },
      });
  }

  shouldAddSyllabusButton(row: number): boolean {
    let pen_cra_cod = Number(this.PlanEstudio.pen_cra_cod);
    let pen_nro = Number(this.PlanEstudio.pen_nro);
    let syllabusRow = this.syllabus[row];
    if (
      syllabusRow.proyecto_curricular_ids == undefined ||
      syllabusRow.proyecto_curricular_ids.length == 0 ||
      syllabusRow.plan_estudios_ids == undefined ||
      syllabusRow.plan_estudios_ids.length == 0
    ) {
      return true;
    } else if (
      syllabusRow.proyecto_curricular_ids.includes(pen_cra_cod) &&
      syllabusRow.plan_estudios_ids.includes(pen_nro)
    ) {
      return false;
    }
    return true;
  }

  addProjectPlan2Syllabus(row: number) {
    Swal.fire({
      icon: 'warning',
      title: '¿Está seguro de asignar el Syllabus?',
      text: `Va a asignar el Plan ${this.PlanEstudio.cra_nombre} y Programa ${this.Proyecto.Nombre}`,
      showConfirmButton: true,
      showCancelButton: true,
      cancelButtonText: 'Cancelar',
    }).then((result: any) => {
      if (result.isConfirmed) {
        let pen_cra_cod = Number(this.PlanEstudio.pen_cra_cod);
        let pen_nro = Number(this.PlanEstudio.pen_nro);
        const syllabus: Syllabus = this.syllabus[row];

        if (
          syllabus.proyecto_curricular_ids == undefined ||
          syllabus.proyecto_curricular_ids.length == 0
        ) {
          syllabus.proyecto_curricular_ids = [pen_cra_cod];
        } else if (syllabus.proyecto_curricular_ids.includes(pen_cra_cod)) {
        } else {
          syllabus.proyecto_curricular_ids = syllabus.proyecto_curricular_ids;
          syllabus.proyecto_curricular_ids.push(pen_cra_cod);
        }

        if (
          syllabus.plan_estudios_ids == undefined ||
          syllabus.plan_estudios_ids.length == 0
        ) {
          syllabus.plan_estudios_ids = [pen_nro];
        } else if (syllabus.plan_estudios_ids.includes(pen_nro)) {
        } else {
          syllabus.plan_estudios_ids = syllabus.plan_estudios_ids;
          syllabus.plan_estudios_ids.push(pen_nro);
        }
        this.updateVersionSyllabus(syllabus);
      }
    });
  }

  removeProjectPlan2Syllabus(row: number) {
    Swal.fire({
      icon: 'warning',
      title: '¿Está seguro de remover el Programa y Plan del Syllabus?',
      text: `Va a remover el Plan ${this.PlanEstudio.cra_nombre} y Programa ${this.Proyecto.Nombre}`,
      showConfirmButton: true,
      showCancelButton: true,
      cancelButtonText: 'Cancelar',
    }).then((result: any) => {
      if (result.isConfirmed) {
        let pen_cra_cod = Number(this.PlanEstudio.pen_cra_cod);
        let pen_nro = Number(this.PlanEstudio.pen_nro);
        const syllabus: Syllabus = this.syllabus[row];

        // Eliminación del plan de estudios
        if (syllabus.plan_estudios_ids.includes(pen_nro)) {
          syllabus.plan_estudios_ids = syllabus.plan_estudios_ids.filter(
            (pe_id) => pe_id !== pen_nro
          );

          // Verificar si hay otros planes en el mismo proyecto curricular
          let otherPlansInProject = syllabus.plan_estudios_ids.some((pid) => {
            return this.syllabus.find(
              (s) =>
                s.proyecto_curricular_ids.includes(pen_cra_cod) &&
                s.plan_estudios_ids.includes(pid)
            );
          });

          // Eliminación del proyecto si no hay otros planes asociados al mismo proyecto
          if (!otherPlansInProject) {
            syllabus.proyecto_curricular_ids =
              syllabus.proyecto_curricular_ids.filter(
                (p_id) => p_id !== pen_cra_cod
              );
          }
        }

        this.updateVersionSyllabus(syllabus);
      }
    });
  }

  shouldRemoveSyllabusButton(row: number): boolean {
    let pen_cra_cod = Number(this.PlanEstudio.pen_cra_cod);
    let pen_nro = Number(this.PlanEstudio.pen_nro);
    const syllabusRow = this.syllabus[row];

    if (
      syllabusRow.proyecto_curricular_ids == undefined ||
      syllabusRow.proyecto_curricular_ids.length == 0
    ) {
      return false;
    } else if (
      syllabusRow.proyecto_curricular_ids.includes(pen_cra_cod) &&
      syllabusRow.plan_estudios_ids.includes(pen_nro)
    ) {
      return true;
    }
    return false;
  }

  openAsignarDocente(row?: number) {
    const data: any = { documento: this.flujoService.getDocumento() };
    if (row !== undefined && row !== null && this.syllabus[row]) {
      data.syllabus_code = this.syllabus[row].syllabus_code;
    } else {
      data.espacio_academico_id = Number(this.EspacioAcademico.asi_cod);
      data.proyecto_curricular_ids = [Number(this.PlanEstudio.pen_cra_cod)];
      data.plan_estudios_ids = [Number(this.PlanEstudio.pen_nro)];
    }
    const dialogRef = this.dialog.open(AsignarDocenteComponent, {
      width: '560px',
      maxWidth: '94vw',
      panelClass: 'sga-modal-panel',
      data,
    });
    dialogRef.afterClosed().subscribe((asignado) => {
      if (asignado) {
        this.changeDataTableSyllabus();
      }
    });
  }

  FormEditSyllabus(row: number) {
    const formBusqueda = document.getElementById('workspace');
    formBusqueda?.scrollIntoView({ behavior: 'instant', block: 'start' });
    this.syllabusService.setisNew(false);
    this.Syllabus = this.syllabus[row];
    this.syllabusService.setSyllabus(this.Syllabus);
    if (this.validateMultipleOwnerSyllabus()) {
      Swal.fire({
        icon: 'warning',
        title: '¿Está seguro de actualizar el Syllabus?',
        text: 'El syllabus que quiere editar pertenece a múltiples proyectos o planes, por lo tanto, la actualización afecta todos.',
        showConfirmButton: true,
        showCancelButton: true,
        cancelButtonText: 'Cancelar',
      }).then((result: any) => {
        if (result.isConfirmed) {
          this.router.navigate(['/crear_syllabus'], {
            skipLocationChange: true,
          });
        }
      });
    } else {
      this.router.navigate(['/crear_syllabus'], { skipLocationChange: true });
    }
  }
}

export interface SyllabusInterface {
  version: string;
  proyecto: string;
  plan_estudios: string;
  semestre: string;
  espacio_academico: string;
  asignado?: boolean;
  estadoAsignacion?: string;
  docenteAsignado?: string;
  fechaLimiteAsignacion?: string;
}
