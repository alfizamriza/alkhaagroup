export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      activity_logs: {
        Row: {
          action: string
          created_at: string
          id: number
          new_data: Json | null
          old_data: Json | null
          record_id: string | null
          table_name: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          table_name: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          table_name?: string
          user_id?: string | null
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          key: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      barber_category_commissions: {
        Row: {
          barber_id: string
          category_id: string
          commission_type: Database["public"]["Enums"]["commission_type"]
          commission_value: number
        }
        ComputedFields: never
        Insert: {
          barber_id: string
          category_id: string
          commission_type: Database["public"]["Enums"]["commission_type"]
          commission_value?: number
        }
        Update: {
          barber_id?: string
          category_id?: string
          commission_type?: Database["public"]["Enums"]["commission_type"]
          commission_value?: number
        }
        Relationships: [
          {
            foreignKeyName: "barber_category_commissions_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "barbers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barber_category_commissions_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "barbers_pick"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barber_category_commissions_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "public_barbers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barber_category_commissions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "public_service_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barber_category_commissions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "service_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      barber_transactions: {
        Row: {
          barber_id: string
          booking_id: string | null
          created_at: string
          created_by: string
          customer_id: string | null
          customer_name: string | null
          id: string
          notes: string | null
          payment_method_id: string | null
          proof_path: string | null
          total: number
          trx_at: string
        }
        ComputedFields: never
        Insert: {
          barber_id: string
          booking_id?: string | null
          created_at?: string
          created_by?: string
          customer_id?: string | null
          customer_name?: string | null
          id?: string
          notes?: string | null
          payment_method_id?: string | null
          proof_path?: string | null
          total?: number
          trx_at?: string
        }
        Update: {
          barber_id?: string
          booking_id?: string | null
          created_at?: string
          created_by?: string
          customer_id?: string | null
          customer_name?: string | null
          id?: string
          notes?: string | null
          payment_method_id?: string | null
          proof_path?: string | null
          total?: number
          trx_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "barber_transactions_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "barbers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barber_transactions_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "barbers_pick"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barber_transactions_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "public_barbers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barber_transactions_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barber_transactions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barber_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barber_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_stats"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "barber_transactions_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
        ]
      }
      barbers: {
        Row: {
          commission_type: Database["public"]["Enums"]["commission_type"]
          commission_value: number
          created_at: string
          id: string
          is_active: boolean
          name: string
          phone: string | null
          photo_path: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          commission_type?: Database["public"]["Enums"]["commission_type"]
          commission_value?: number
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          phone?: string | null
          photo_path?: string | null
          updated_at?: string
        }
        Update: {
          commission_type?: Database["public"]["Enums"]["commission_type"]
          commission_value?: number
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          phone?: string | null
          photo_path?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      booking_attempts: {
        Row: {
          booking_id: string
          created_at: string
          ip_hash: string
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          created_at?: string
          ip_hash: string
        }
        Update: {
          booking_id?: string
          created_at?: string
          ip_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "booking_attempts_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: true
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          barber_id: string | null
          booking_date: string
          booking_time: string
          created_at: string
          customer_name: string
          customer_phone: string
          id: string
          notes: string | null
          service_id: string
          status: Database["public"]["Enums"]["booking_status"]
          transaction_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barber_id?: string | null
          booking_date: string
          booking_time: string
          created_at?: string
          customer_name: string
          customer_phone: string
          id?: string
          notes?: string | null
          service_id: string
          status?: Database["public"]["Enums"]["booking_status"]
          transaction_id?: string | null
          updated_at?: string
        }
        Update: {
          barber_id?: string | null
          booking_date?: string
          booking_time?: string
          created_at?: string
          customer_name?: string
          customer_phone?: string
          id?: string
          notes?: string | null
          service_id?: string
          status?: Database["public"]["Enums"]["booking_status"]
          transaction_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bookings_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "barbers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "barbers_pick"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "public_barbers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "public_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_transaction_fk"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "barber_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      corrections: {
        Row: {
          action: string
          after: Json | null
          amount_delta: number | null
          barber_id: string | null
          before: NonNullable<Json>
          business: Database["public"]["Enums"]["business_type"]
          commission_delta: number | null
          created_at: string
          created_by: string
          data_date: string
          id: string
          new_data_date: string | null
          reason: string
          record_id: string
          table_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          after?: Json | null
          amount_delta?: number | null
          barber_id?: string | null
          before: NonNullable<Json>
          business: Database["public"]["Enums"]["business_type"]
          commission_delta?: number | null
          created_at?: string
          created_by?: string
          data_date: string
          id?: string
          new_data_date?: string | null
          reason: string
          record_id: string
          table_name: string
        }
        Update: {
          action?: string
          after?: Json | null
          amount_delta?: number | null
          barber_id?: string | null
          before?: NonNullable<Json>
          business?: Database["public"]["Enums"]["business_type"]
          commission_delta?: number | null
          created_at?: string
          created_by?: string
          data_date?: string
          id?: string
          new_data_date?: string | null
          reason?: string
          record_id?: string
          table_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "corrections_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_reminders: {
        Row: {
          channel: string
          customer_id: string
          id: string
          message_text: string
          sent_at: string
          sent_by: string
          template_id: string | null
        }
        ComputedFields: never
        Insert: {
          channel?: string
          customer_id: string
          id?: string
          message_text: string
          sent_at?: string
          sent_by?: string
          template_id?: string | null
        }
        Update: {
          channel?: string
          customer_id?: string
          id?: string
          message_text?: string
          sent_at?: string
          sent_by?: string
          template_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_reminders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_reminders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_stats"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "customer_reminders_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_reminders_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "message_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          birth_date: string | null
          consent_at: string | null
          created_at: string
          created_by: string
          id: string
          marketing_consent: boolean
          name: string
          notes: string | null
          opt_out_at: string | null
          phone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          birth_date?: string | null
          consent_at?: string | null
          created_at?: string
          created_by?: string
          id?: string
          marketing_consent?: boolean
          name: string
          notes?: string | null
          opt_out_at?: string | null
          phone: string
          updated_at?: string
        }
        Update: {
          birth_date?: string | null
          consent_at?: string | null
          created_at?: string
          created_by?: string
          id?: string
          marketing_consent?: boolean
          name?: string
          notes?: string | null
          opt_out_at?: string | null
          phone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_categories: {
        Row: {
          business: Database["public"]["Enums"]["business_type"]
          id: string
          is_active: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          business: Database["public"]["Enums"]["business_type"]
          id?: string
          is_active?: boolean
          name: string
        }
        Update: {
          business?: Database["public"]["Enums"]["business_type"]
          id?: string
          is_active?: boolean
          name?: string
        }
        Relationships: []
      }
      expenses: {
        Row: {
          amount: number
          business: Database["public"]["Enums"]["business_type"]
          category_id: string | null
          created_at: string
          created_by: string
          description: string | null
          expense_date: string
          id: string
          receipt_path: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          business: Database["public"]["Enums"]["business_type"]
          category_id?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          expense_date?: string
          id?: string
          receipt_path?: string | null
        }
        Update: {
          amount?: number
          business?: Database["public"]["Enums"]["business_type"]
          category_id?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          expense_date?: string
          id?: string
          receipt_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expenses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      facilities: {
        Row: {
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
        }
        Update: {
          id?: string
          name?: string
        }
        Relationships: []
      }
      media_files: {
        Row: {
          business: Database["public"]["Enums"]["business_type"]
          caption: string | null
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["media_kind"]
          ref_id: string | null
          ref_table: string | null
          storage_path: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          business: Database["public"]["Enums"]["business_type"]
          caption?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["media_kind"]
          ref_id?: string | null
          ref_table?: string | null
          storage_path: string
          uploaded_by?: string
        }
        Update: {
          business?: Database["public"]["Enums"]["business_type"]
          caption?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["media_kind"]
          ref_id?: string | null
          ref_table?: string | null
          storage_path?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "media_files_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      message_templates: {
        Row: {
          body: string
          created_at: string
          id: string
          is_active: boolean
          kind: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          is_active?: boolean
          kind: string
          name: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      midtrans_payments: {
        Row: {
          amount: number
          barber_id: string
          booking_id: string | null
          created_at: string
          created_by: string
          customer_id: string | null
          customer_name: string | null
          expiry_time: string | null
          finalized_at: string | null
          fraud_status: string | null
          id: string
          items: NonNullable<Json>
          midtrans_transaction_id: string | null
          order_id: string
          payment_method_id: string
          qr_url: string | null
          raw_payload: Json | null
          status: string
          transaction_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          barber_id: string
          booking_id?: string | null
          created_at?: string
          created_by?: string
          customer_id?: string | null
          customer_name?: string | null
          expiry_time?: string | null
          finalized_at?: string | null
          fraud_status?: string | null
          id?: string
          items: NonNullable<Json>
          midtrans_transaction_id?: string | null
          order_id: string
          payment_method_id: string
          qr_url?: string | null
          raw_payload?: Json | null
          status?: string
          transaction_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          barber_id?: string
          booking_id?: string | null
          created_at?: string
          created_by?: string
          customer_id?: string | null
          customer_name?: string | null
          expiry_time?: string | null
          finalized_at?: string | null
          fraud_status?: string | null
          id?: string
          items?: NonNullable<Json>
          midtrans_transaction_id?: string | null
          order_id?: string
          payment_method_id?: string
          qr_url?: string | null
          raw_payload?: Json | null
          status?: string
          transaction_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "midtrans_payments_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "barbers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "midtrans_payments_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "barbers_pick"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "midtrans_payments_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "public_barbers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "midtrans_payments_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "midtrans_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "midtrans_payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "midtrans_payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_stats"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "midtrans_payments_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "midtrans_payments_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: true
            referencedRelation: "barber_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_methods: {
        Row: {
          gateway: string | null
          id: string
          is_active: boolean
          name: string
          requires_proof: boolean
        }
        ComputedFields: never
        Insert: {
          gateway?: string | null
          id?: string
          is_active?: boolean
          name: string
          requires_proof?: boolean
        }
        Update: {
          gateway?: string | null
          id?: string
          is_active?: boolean
          name?: string
          requires_proof?: boolean
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string
          id: string
          is_active: boolean
          role: Database["public"]["Enums"]["user_role"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name: string
          id: string
          is_active?: boolean
          role: Database["public"]["Enums"]["user_role"]
        }
        Update: {
          created_at?: string
          full_name?: string
          id?: string
          is_active?: boolean
          role?: Database["public"]["Enums"]["user_role"]
        }
        Relationships: []
      }
      rent_invoices: {
        Row: {
          amount: number
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          created_by: string | null
          due_date: string
          id: string
          notes: string | null
          period_end: string
          period_start: string
          room_id: string
          status: Database["public"]["Enums"]["invoice_status"]
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string | null
          due_date: string
          id?: string
          notes?: string | null
          period_end: string
          period_start: string
          room_id: string
          status?: Database["public"]["Enums"]["invoice_status"]
          tenant_id: string
        }
        Update: {
          amount?: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string
          id?: string
          notes?: string | null
          period_end?: string
          period_start?: string
          room_id?: string
          status?: Database["public"]["Enums"]["invoice_status"]
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rent_invoices_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rent_invoices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rent_invoices_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rent_invoices_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "v_room_map"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rent_invoices_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rent_invoices_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "v_room_map"
            referencedColumns: ["tenant_id"]
          },
        ]
      }
      rent_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: string
          invoice_id: string
          notes: string | null
          paid_at: string
          payment_method_id: string | null
          proof_path: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_id: string
          notes?: string | null
          paid_at?: string
          payment_method_id?: string | null
          proof_path?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_id?: string
          notes?: string | null
          paid_at?: string
          payment_method_id?: string | null
          proof_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rent_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rent_payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "rent_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rent_payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "v_rent_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rent_payments_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
        ]
      }
      room_facilities: {
        Row: {
          facility_id: string
          room_id: string
        }
        ComputedFields: never
        Insert: {
          facility_id: string
          room_id: string
        }
        Update: {
          facility_id?: string
          room_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_facilities_facility_id_fkey"
            columns: ["facility_id"]
            isOneToOne: false
            referencedRelation: "facilities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_facilities_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_facilities_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "v_room_map"
            referencedColumns: ["id"]
          },
        ]
      }
      room_types: {
        Row: {
          base_period: Database["public"]["Enums"]["rent_period"]
          base_price: number
          description: string | null
          id: string
          is_active: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          base_period?: Database["public"]["Enums"]["rent_period"]
          base_price?: number
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
        }
        Update: {
          base_period?: Database["public"]["Enums"]["rent_period"]
          base_price?: number
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
        }
        Relationships: []
      }
      rooms: {
        Row: {
          created_at: string
          description: string | null
          floor: number
          id: string
          is_active: boolean
          price: number
          price_period: Database["public"]["Enums"]["rent_period"]
          room_number: string
          room_type_id: string | null
          sort_order: number
          status: Database["public"]["Enums"]["room_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          floor?: number
          id?: string
          is_active?: boolean
          price: number
          price_period?: Database["public"]["Enums"]["rent_period"]
          room_number: string
          room_type_id?: string | null
          sort_order?: number
          status?: Database["public"]["Enums"]["room_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          floor?: number
          id?: string
          is_active?: boolean
          price?: number
          price_period?: Database["public"]["Enums"]["rent_period"]
          room_number?: string
          room_type_id?: string | null
          sort_order?: number
          status?: Database["public"]["Enums"]["room_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rooms_room_type_id_fkey"
            columns: ["room_type_id"]
            isOneToOne: false
            referencedRelation: "room_types"
            referencedColumns: ["id"]
          },
        ]
      }
      service_categories: {
        Row: {
          id: string
          name: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          sort_order?: number
        }
        Update: {
          id?: string
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      services: {
        Row: {
          category_id: string
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          is_addon: boolean
          is_flexible_price: boolean
          name: string
          price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_addon?: boolean
          is_flexible_price?: boolean
          name: string
          price: number
          updated_at?: string
        }
        Update: {
          category_id?: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_addon?: boolean
          is_flexible_price?: boolean
          name?: string
          price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "services_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "public_service_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "services_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "service_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_items: {
        Row: {
          id: string
          is_active: boolean
          min_quantity: number
          name: string
          quantity: number
          unit: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_active?: boolean
          min_quantity?: number
          name: string
          quantity?: number
          unit?: string
        }
        Update: {
          id?: string
          is_active?: boolean
          min_quantity?: number
          name?: string
          quantity?: number
          unit?: string
        }
        Relationships: []
      }
      stock_movements: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          item_id: string
          movement_type: Database["public"]["Enums"]["stock_movement_type"]
          notes: string | null
          qty: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          item_id: string
          movement_type: Database["public"]["Enums"]["stock_movement_type"]
          notes?: string | null
          qty: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          item_id?: string
          movement_type?: Database["public"]["Enums"]["stock_movement_type"]
          notes?: string | null
          qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "v_low_stock"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          created_at: string
          created_by: string | null
          deposit: number
          end_date: string | null
          full_name: string
          id: string
          notes: string | null
          phone: string | null
          room_id: string
          start_date: string
          status: Database["public"]["Enums"]["tenant_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          deposit?: number
          end_date?: string | null
          full_name: string
          id?: string
          notes?: string | null
          phone?: string | null
          room_id: string
          start_date: string
          status?: Database["public"]["Enums"]["tenant_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deposit?: number
          end_date?: string | null
          full_name?: string
          id?: string
          notes?: string | null
          phone?: string | null
          room_id?: string
          start_date?: string
          status?: Database["public"]["Enums"]["tenant_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenants_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenants_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenants_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "v_room_map"
            referencedColumns: ["id"]
          },
        ]
      }
      transaction_items: {
        Row: {
          commission_amount: number
          id: string
          price: number | null
          qty: number
          service_id: string
          service_name: string | null
          transaction_id: string
        }
        ComputedFields: never
        Insert: {
          commission_amount?: number
          id?: string
          price?: number | null
          qty?: number
          service_id: string
          service_name?: string | null
          transaction_id: string
        }
        Update: {
          commission_amount?: number
          id?: string
          price?: number | null
          qty?: number
          service_id?: string
          service_name?: string | null
          transaction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_items_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "public_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_items_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_items_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "barber_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      barbers_pick: {
        Row: {
          id: string | null
          is_active: boolean | null
          name: string | null
          photo_path: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string | null
          is_active?: boolean | null
          name?: string | null
          photo_path?: string | null
        }
        Update: {
          id?: string | null
          is_active?: boolean | null
          name?: string | null
          photo_path?: string | null
        }
        Relationships: []
      }
      public_barbers: {
        Row: {
          id: string | null
          name: string | null
          photo_path: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string | null
          name?: string | null
          photo_path?: string | null
        }
        Update: {
          id?: string | null
          name?: string | null
          photo_path?: string | null
        }
        Relationships: []
      }
      public_service_categories: {
        Row: {
          id: string | null
          name: string | null
          sort_order: number | null
        }
        ComputedFields: never
        Insert: {
          id?: string | null
          name?: string | null
          sort_order?: number | null
        }
        Update: {
          id?: string | null
          name?: string | null
          sort_order?: number | null
        }
        Relationships: []
      }
      public_services: {
        Row: {
          category_id: string | null
          description: string | null
          id: string | null
          is_flexible_price: boolean | null
          name: string | null
          price: number | null
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          description?: string | null
          id?: string | null
          is_flexible_price?: boolean | null
          name?: string | null
          price?: number | null
        }
        Update: {
          category_id?: string | null
          description?: string | null
          id?: string | null
          is_flexible_price?: boolean | null
          name?: string | null
          price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "services_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "public_service_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "services_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "service_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      v_barber_daily: {
        Row: {
          barber_id: string | null
          barber_name: string | null
          jumlah_transaksi: number | null
          komisi: number | null
          pendapatan: number | null
          trx_date: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "barber_transactions_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "barbers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barber_transactions_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "barbers_pick"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barber_transactions_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "public_barbers"
            referencedColumns: ["id"]
          },
        ]
      }
      v_customer_stats: {
        Row: {
          customer_id: string | null
          days_since_last_visit: number | null
          favorite_service: string | null
          last_barber: string | null
          last_visit_at: string | null
          total_spent: number | null
          visit_count: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_low_stock: {
        Row: {
          id: string | null
          min_quantity: number | null
          name: string | null
          quantity: number | null
          unit: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string | null
          min_quantity?: number | null
          name?: string | null
          quantity?: number | null
          unit?: string | null
        }
        Update: {
          id?: string | null
          min_quantity?: number | null
          name?: string | null
          quantity?: number | null
          unit?: string | null
        }
        Relationships: []
      }
      v_monthly_summary: {
        Row: {
          business: Database["public"]["Enums"]["business_type"] | null
          laba: number | null
          month: string | null
          pemasukan: number | null
          pengeluaran: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_rent_invoices: {
        Row: {
          amount: number | null
          due_date: string | null
          id: string | null
          is_overdue: boolean | null
          paid_amount: number | null
          period_end: string | null
          period_start: string | null
          remaining_amount: number | null
          room_id: string | null
          room_number: string | null
          status: Database["public"]["Enums"]["invoice_status"] | null
          tenant_id: string | null
          tenant_name: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "rent_invoices_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rent_invoices_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "v_room_map"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rent_invoices_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rent_invoices_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "v_room_map"
            referencedColumns: ["tenant_id"]
          },
        ]
      }
      v_room_map: {
        Row: {
          end_date: string | null
          floor: number | null
          has_overdue: boolean | null
          id: string | null
          price: number | null
          price_period: Database["public"]["Enums"]["rent_period"] | null
          room_number: string | null
          room_type: string | null
          sort_order: number | null
          status: Database["public"]["Enums"]["room_status"] | null
          tenant_id: string | null
          tenant_name: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      app_role: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["user_role"]
      }
      booked_slots: {
        Args: { p_barber?: string; p_date: string }
        Returns: string[]
      }
      booking_config: { Args: Record<PropertyKey, never>; Returns: Json }
      correct_cancel_rent_invoice: {
        Args: { p_id: string; p_reason: string }
        Returns: string
      }
      correct_delete_expense: {
        Args: { p_id: string; p_reason: string }
        Returns: string
      }
      correct_delete_rent_invoice: {
        Args: { p_id: string; p_reason: string }
        Returns: string
      }
      correct_delete_rent_payment: {
        Args: { p_id: string; p_reason: string }
        Returns: string
      }
      correct_delete_transaction: {
        Args: { p_id: string; p_reason: string }
        Returns: string
      }
      correct_update_expense: {
        Args: {
          p_amount: number
          p_category_id: string
          p_description: string
          p_expense_date: string
          p_id: string
          p_reason: string
        }
        Returns: string
      }
      correct_update_transaction_item: {
        Args: {
          p_item_id: string
          p_price: number
          p_qty: number
          p_reason: string
        }
        Returns: string
      }
      correction_begin: { Args: { p_reason: string }; Returns: string }
      create_barber_transaction: {
        Args: {
          p_barber_id: string
          p_booking_id?: string
          p_customer_id?: string
          p_customer_name: string
          p_items: Json
          p_midtrans_order_id?: string
          p_payment_method_id: string
          p_proof_path?: string
        }
        Returns: Json
      }
      create_booking: {
        Args: {
          p_barber: string
          p_date: string
          p_ip_hash?: string
          p_name: string
          p_notes?: string
          p_phone: string
          p_service: string
          p_time: string
        }
        Returns: string
      }
      crm_setting: {
        Args: { p_default: number; p_key: string }
        Returns: number
      }
      customer_list: {
        Args: {
          p_days?: number
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_segment?: string
        }
        Returns: {
          birth_date: string
          days_since_last_visit: number
          favorite_service: string
          id: string
          last_barber: string
          last_reminder_at: string
          last_visit_at: string
          marketing_consent: boolean
          name: string
          opt_out_at: string
          phone: string
          total_count: number
          total_spent: number
          visit_count: number
        }[]
      }
      customer_segment_counts: { Args: { p_days?: number }; Returns: Json }
      customer_visits: {
        Args: { p_customer_id: string; p_limit?: number }
        Returns: {
          barber: string
          payment_method: string
          services: string
          total: number
          transaction_id: string
          trx_at: string
        }[]
      }
      customer_winback_card: {
        Args: { p_limit?: number; p_tab: string }
        Returns: {
          days_since_last_visit: number
          id: string
          last_reminder_at: string
          last_service: string
          max_days: number
          min_days: number
          name: string
          total_count: number
        }[]
      }
      generate_rent_invoices: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      link_booking_transaction: {
        Args: { p_booking_id: string; p_transaction_id: string }
        Returns: undefined
      }
      mask_phone: { Args: { p: string }; Returns: string }
      midtrans_apply_status: {
        Args: {
          p_fraud_status: string
          p_gross_amount: number
          p_order_id: string
          p_raw: Json
          p_status: string
          p_transaction_id: string
        }
        Returns: string
      }
      midtrans_link_transaction: {
        Args: { p_order_id: string; p_transaction_id: string }
        Returns: undefined
      }
      normalize_phone: { Args: { p: string }; Returns: string }
      report_barbers: {
        Args: { p_from: string; p_to: string }
        Returns: {
          barber_id: string
          barber_name: string
          commission_type: Database["public"]["Enums"]["commission_type"]
          commission_value: number
          faktor_gaji: number
          gaji_tetap: number
          is_active: boolean
          jumlah_transaksi: number
          komisi: number
          pendapatan: number
          total: number
        }[]
      }
      report_expense_categories: {
        Args: { p_from: string; p_to: string }
        Returns: {
          business: Database["public"]["Enums"]["business_type"]
          category_name: string
          jumlah: number
          nominal: number
        }[]
      }
      report_guard: {
        Args: { p_from: string; p_to: string }
        Returns: undefined
      }
      report_kost_rooms: {
        Args: { p_from: string; p_to: string }
        Returns: {
          jumlah: number
          nominal: number
          room_id: string
          room_number: string
        }[]
      }
      report_occupancy: {
        Args: { p_from: string; p_to: string }
        Returns: {
          hari: number
          hari_kamar_terisi: number
          hari_kamar_tersedia: number
          kamar: number
          tingkat: number
        }[]
      }
      report_payment_methods: {
        Args: { p_from: string; p_to: string }
        Returns: {
          business: Database["public"]["Enums"]["business_type"]
          jumlah: number
          method_name: string
          nominal: number
        }[]
      }
      report_services: {
        Args: { p_from: string; p_to: string }
        Returns: {
          category_name: string
          pendapatan: number
          qty: number
          service_name: string
        }[]
      }
      report_totals: {
        Args: { p_from: string; p_to: string }
        Returns: {
          business: Database["public"]["Enums"]["business_type"]
          laba: number
          pemasukan: number
          pengeluaran: number
        }[]
      }
      report_trend: {
        Args: { p_from: string; p_grain: string; p_to: string }
        Returns: {
          business: Database["public"]["Enums"]["business_type"]
          pemasukan: number
          pengeluaran: number
          period: string
        }[]
      }
      set_booking_status: {
        Args: {
          p_booking_id: string
          p_status: Database["public"]["Enums"]["booking_status"]
        }
        Returns: Database["public"]["Enums"]["booking_status"]
      }
      today_wib: { Args: Record<PropertyKey, never>; Returns: string }
    }
    Enums: {
      booking_status:
        | "menunggu"
        | "dikonfirmasi"
        | "ditolak"
        | "selesai"
        | "batal"
      business_type: "kost" | "barber"
      commission_type: "persen" | "nominal_per_layanan" | "gaji_tetap"
      invoice_status: "belum_bayar" | "sebagian" | "lunas"
      media_kind: "foto" | "dokumen"
      rent_period: "bulanan" | "tahunan"
      room_status: "kosong" | "terisi" | "perbaikan"
      stock_movement_type: "masuk" | "keluar" | "koreksi"
      tenant_status: "aktif" | "selesai"
      user_role: "super_admin" | "kasir_barber" | "admin_kost"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      booking_status: [
        "menunggu",
        "dikonfirmasi",
        "ditolak",
        "selesai",
        "batal",
      ],
      business_type: ["kost", "barber"],
      commission_type: ["persen", "nominal_per_layanan", "gaji_tetap"],
      invoice_status: ["belum_bayar", "sebagian", "lunas"],
      media_kind: ["foto", "dokumen"],
      rent_period: ["bulanan", "tahunan"],
      room_status: ["kosong", "terisi", "perbaikan"],
      stock_movement_type: ["masuk", "keluar", "koreksi"],
      tenant_status: ["aktif", "selesai"],
      user_role: ["super_admin", "kasir_barber", "admin_kost"],
    },
  },
} as const
